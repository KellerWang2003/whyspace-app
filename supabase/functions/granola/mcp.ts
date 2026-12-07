// Reading someone's meetings from Granola's MCP server, signed in as them.
//
// MCP over HTTP: each message is a JSON-RPC request POSTed to the server, which answers with JSON or
// with a short event stream. The first one (initialize) opens a session, named by the Mcp-Session-Id
// header, which every later one carries. Two of Granola's tools are used, and both answer in text
// shaped like XML:
//
//   search_meetings { from_date, limit }  -> <meeting id="not_…" title="…" meeting_at="…"> per note,
//      newest first, with calendar events that haven't ended in a separate <upcoming_meetings>.
//   get_meetings { meeting_ids, attachments: 'none' } -> per meeting <known_participants>,
//      <private_notes> and <summary> (Markdown). A meeting has no summary until it has ended.
//
// What the meetings say is other people's words: it's only passed on to the duet function's meetings
// job, which treats it as data, and nothing here keeps it.

import { RESOURCE } from './oauth.ts'

export class SignedOut extends Error {}

const PROTOCOL = '2025-06-18'

type Rpc = { result?: Record<string, unknown>; error?: { code: number; message: string } }

export class Granola {
  private session: string | null = null
  private id = 0
  private token: string

  constructor(token: string) {
    this.token = token
  }

  private async post(message: Record<string, unknown>): Promise<Rpc | null> {
    const headers: Record<string, string> = {
      Authorization: `Bearer ${this.token}`,
      'Content-Type': 'application/json',
      Accept: 'application/json, text/event-stream',
      'MCP-Protocol-Version': PROTOCOL
    }
    if (this.session) headers['Mcp-Session-Id'] = this.session
    const res = await fetch(RESOURCE, {
      method: 'POST',
      headers,
      body: JSON.stringify(message),
      signal: AbortSignal.timeout(25000)
    })
    if (res.status === 401) throw new SignedOut()
    if (res.status === 429) throw new Error('Granola says too many requests')
    const session = res.headers.get('Mcp-Session-Id')
    if (session) this.session = session
    if (!('id' in message)) return null // a notification: nothing comes back
    if (!res.ok) throw new Error(`Granola answered ${res.status}`)
    const type = res.headers.get('Content-Type') ?? ''
    const text = await res.text()
    if (type.includes('text/event-stream')) return answerIn(text, message.id as number)
    return JSON.parse(text) as Rpc
  }

  private async request(
    method: string,
    params: Record<string, unknown>
  ): Promise<Record<string, unknown>> {
    const answer = await this.post({ jsonrpc: '2.0', id: ++this.id, method, params })
    if (!answer) throw new Error(`Granola didn't answer ${method}`)
    if (answer.error) throw new Error(`Granola: ${method}: ${answer.error.message}`)
    return answer.result ?? {}
  }

  async open(): Promise<void> {
    await this.request('initialize', {
      protocolVersion: PROTOCOL,
      capabilities: {},
      clientInfo: { name: 'Whyspace', version: '1.0.0' }
    })
    await this.post({ jsonrpc: '2.0', method: 'notifications/initialized' })
  }

  /** A tool's answer as text. */
  async call(name: string, args: Record<string, unknown>): Promise<string> {
    const result = await this.request('tools/call', { name, arguments: args })
    const text = ((result.content as { type: string; text?: string }[] | undefined) ?? [])
      .filter((c) => c.type === 'text' && typeof c.text === 'string')
      .map((c) => c.text)
      .join('\n')
    if (result.isError) throw new Error(`Granola: ${name}: ${text.slice(0, 300)}`)
    return text
  }

  async close(): Promise<void> {
    if (!this.session) return
    try {
      await fetch(RESOURCE, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${this.token}`, 'Mcp-Session-Id': this.session },
        signal: AbortSignal.timeout(5000)
      })
    } catch {
      // the session ends on its own
    }
  }
}

// The JSON-RPC answer with this id, from an event stream's data lines.
function answerIn(stream: string, id: number): Rpc | null {
  for (const event of stream.split(/\r?\n\r?\n/)) {
    const data = event
      .split(/\r?\n/)
      .filter((line) => line.startsWith('data:'))
      .map((line) => line.slice(5).trimStart())
      .join('\n')
    if (!data) continue
    try {
      const message = JSON.parse(data)
      if (message && message.id === id) return message as Rpc
    } catch {
      // not JSON: skip
    }
  }
  return null
}

// Reading the answers ----------------------------------------------------------------------------

const ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" }
function unescape(text: string): string {
  return text.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (whole, name: string) => {
    if (name[0] === '#') {
      const code =
        name[1] === 'x' || name[1] === 'X'
          ? parseInt(name.slice(2), 16)
          : parseInt(name.slice(1), 10)
      return Number.isFinite(code) ? String.fromCodePoint(code) : whole
    }
    return ENTITIES[name.toLowerCase()] ?? whole
  })
}

function attributes(tag: string): Record<string, string> {
  const out: Record<string, string> = {}
  for (const m of tag.matchAll(/([a-z_]+)="([^"]*)"/gi)) out[m[1]] = unescape(m[2])
  return out
}

export type Listed = { id: string; title: string; at: string | null }

/** The notes search_meetings lists, leaving out calendar events that haven't ended. */
export function listed(text: string): { meetings: Listed[]; cursor: string | null } {
  const upcoming = text.indexOf('<upcoming_meetings')
  const upcomingEnd = text.indexOf('</upcoming_meetings>')
  const body =
    upcoming >= 0 && upcomingEnd > upcoming
      ? text.slice(0, upcoming) + text.slice(upcomingEnd)
      : text
  const meetings: Listed[] = []
  for (const m of body.matchAll(/<meeting\s([^>]*)>/g)) {
    const a = attributes(m[1])
    if (!a.id || a.id.startsWith('evt_')) continue
    meetings.push({ id: a.id, title: a.title || 'A meeting', at: a.meeting_at || null })
  }
  const page = /<pagination\s([^>]*)\/?>/.exec(text)
  const p = page ? attributes(page[1]) : {}
  return { meetings, cursor: p.has_more === 'true' && p.next_cursor ? p.next_cursor : null }
}

export type Meeting = {
  id: string
  title: string
  at: string | null
  /** Who was there, as Granola names them. */
  people: string[]
  /** The meeting's summary and the person's own notes, as Markdown. Empty before it has ended. */
  summary: string
  notes: string
  /** The Granola account's email, from the answer. */
  account: string | null
}

function inner(block: string, tag: string): string {
  const m = new RegExp(`<${tag}(?:\\s[^>]*)?>([\\s\\S]*?)</${tag}>`).exec(block)
  return m ? m[1].trim() : ''
}

// "Keller Wang (note creator) from Inside (k@example.com)" -> "Keller Wang"
function personOf(line: string): string | null {
  const name = line
    .replace(/\s*\(note creator\)/i, '')
    .replace(/\s+from\s.*$/i, '')
    .replace(/\s*\([^)]*@[^)]*\)\s*$/, '')
    .trim()
  return name && name.length <= 80 ? unescape(name) : null
}

/** The meetings get_meetings sent, each with its people, summary and notes. */
export function meetings(text: string): Meeting[] {
  const account = /<connected_user_email>([^<]*)<\/connected_user_email>/.exec(text)?.[1] ?? null
  const out: Meeting[] = []
  for (const m of text.matchAll(/<meeting\s([^>]*)>([\s\S]*?)<\/meeting>/g)) {
    const a = attributes(m[1])
    if (!a.id) continue
    const block = m[2]
    out.push({
      id: a.id,
      title: a.title || 'A meeting',
      at: a.meeting_at || null,
      people: inner(block, 'known_participants')
        .split(/\r?\n/)
        .map(personOf)
        .filter((p): p is string => p !== null)
        .slice(0, 20),
      summary: unescape(inner(block, 'summary')),
      notes: unescape(inner(block, 'private_notes')),
      account: account ? unescape(account.trim()) : null
    })
  }
  return out
}
