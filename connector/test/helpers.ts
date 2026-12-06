// What the tests stand the connector on: a made-up Supabase (its signing keys, the connector's
// database functions, the email function and the clash check) and a small MCP client. Nothing
// here leaves the machine.
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http'
import { generateKeyPairSync, randomUUID, sign, type KeyObject } from 'node:crypto'
import type { AddressInfo } from 'node:net'

export const KEY = 'sb_publishable_test'

/** One call the connector made to a database function. */
export type Called = {
  fn: string
  args: Record<string, unknown>
  token: string | undefined
  apikey: string | undefined
}

/** A refusal from the database, the way Supabase's API words it. */
export class DatabaseSays extends Error {
  readonly status: number
  readonly code: string

  constructor(status: number, code: string, message: string) {
    super(message)
    this.status = status
    this.code = code
  }
}

type Answer = (args: Record<string, unknown>, claims: Record<string, unknown>) => unknown

/** One clash check the connector asked the duet function for. */
export type Checked = { body: Record<string, unknown>; token: string | undefined }

export type Supabase = {
  url: string
  /** 'gone' drops every connection, 'broken' answers 503. */
  trouble: null | 'gone' | 'broken'
  calls: Called[]
  /** The tokens the email function was asked with. */
  emails: string[]
  /** The clash checks the duet function was asked for. */
  checks: Checked[]
  /** What the duet function answers a clash check: 'clear' until a test says otherwise. */
  check: (body: Record<string, unknown>) => { status?: number; body: unknown }
  /** The doc pictures the connector stored, in the order it stored them. */
  uploads: {
    path: string
    type: string
    token: string | undefined
    apikey: string | undefined
    bytes: Buffer
  }[]
  /** How many times the signing keys were read. */
  keysRead: number
  /** A key Supabase doesn't know, for tokens somebody made up. */
  stranger: KeyObject
  /** A token like the ones Supabase's sign-in server gives an AI tool. */
  token(
    claims?: Record<string, unknown>,
    how?: { alg?: string; kid?: string | null; signedBy?: KeyObject }
  ): string
  /** Says what a database function answers from now on. */
  answer(fn: string, answer: Answer): void
  callsTo(fn: string, token?: string): Called[]
  close(): Promise<void>
}

const b64 = (value: unknown): string => Buffer.from(JSON.stringify(value)).toString('base64url')

function claimsOf(token: string | undefined): Record<string, unknown> {
  try {
    return JSON.parse(Buffer.from(token?.split('.')[1] ?? '', 'base64url').toString())
  } catch {
    return {}
  }
}

function bytesOf(request: IncomingMessage): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = []
    request.on('data', (chunk: Buffer) => chunks.push(chunk))
    request.on('end', () => resolve(Buffer.concat(chunks)))
    request.on('error', reject)
  })
}

function bodyOf(request: IncomingMessage): Promise<string> {
  return new Promise((resolve, reject) => {
    let text = ''
    request.setEncoding('utf8')
    request.on('data', (chunk: string) => (text += chunk))
    request.on('end', () => resolve(text))
    request.on('error', reject)
  })
}

function send(response: ServerResponse, status: number, value: unknown): void {
  response.writeHead(status, { 'Content-Type': 'application/json' })
  response.end(JSON.stringify(value))
}

export async function startSupabase(): Promise<Supabase> {
  const kid = randomUUID()
  const { publicKey, privateKey } = generateKeyPairSync('ec', { namedCurve: 'P-256' })
  const answers = new Map<string, Answer>()

  const server = createServer(async (request, response) => {
    if (supabase.trouble === 'gone') return void request.socket.destroy()
    if (supabase.trouble === 'broken')
      return send(response, 503, { message: 'Service unavailable' })

    const path = new URL(request.url ?? '/', 'http://supabase').pathname
    const token = request.headers.authorization?.replace(/^Bearer /, '')
    const apikey = [request.headers.apikey].flat()[0]

    if (path === '/auth/v1/.well-known/jwks.json') {
      supabase.keysRead += 1
      const jwk = publicKey.export({ format: 'jwk' })
      return send(response, 200, {
        keys: [{ ...jwk, kid, alg: 'ES256', use: 'sig', key_ops: ['verify'], ext: true }]
      })
    }

    if (path === '/functions/v1/tool-connected' && request.method === 'POST') {
      supabase.emails.push(token ?? '')
      return send(response, 200, { sent: true })
    }

    if (path === '/functions/v1/duet' && request.method === 'POST') {
      const body = JSON.parse((await bodyOf(request)) || '{}') as Record<string, unknown>
      supabase.checks.push({ body, token })
      const said = supabase.check(body)
      return send(response, said.status ?? 200, said.body)
    }

    const stored = /^\/storage\/v1\/object\/doc-pictures\/(.+)$/.exec(path)?.[1]
    if (stored && request.method === 'POST') {
      const bytes = await bytesOf(request)
      if (supabase.uploads.some((u) => u.path === stored))
        return send(response, 409, {
          statusCode: '409',
          error: 'Duplicate',
          message: 'The resource already exists'
        })
      supabase.uploads.push({
        path: stored,
        type: String(request.headers['content-type']),
        token,
        apikey,
        bytes
      })
      return send(response, 200, { Key: `doc-pictures/${stored}` })
    }

    const fn = /^\/rest\/v1\/rpc\/([a-z_]+)$/.exec(path)?.[1]
    if (fn && request.method === 'POST') {
      const text = await bodyOf(request)
      const args = text ? (JSON.parse(text) as Record<string, unknown>) : {}
      supabase.calls.push({ fn, args, token, apikey })
      const answer = answers.get(fn)
      if (!answer)
        return send(response, 404, {
          code: 'PGRST202',
          message: `Could not find the function public.${fn} in the schema cache`
        })
      try {
        return send(response, 200, await answer(args, claimsOf(token)))
      } catch (e) {
        if (!(e instanceof DatabaseSays)) throw e
        return send(response, e.status, {
          code: e.code,
          message: e.message,
          details: null,
          hint: null
        })
      }
    }

    send(response, 404, { message: 'Not found' })
  })

  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
  const url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`

  const supabase: Supabase = {
    url,
    trouble: null,
    calls: [],
    emails: [],
    checks: [],
    uploads: [],
    check: () => ({ body: { check: 'clear' } }),
    keysRead: 0,
    stranger: generateKeyPairSync('ec', { namedCurve: 'P-256' }).privateKey,
    token(claims = {}, how = {}) {
      const now = Math.floor(Date.now() / 1000)
      const header: Record<string, unknown> = { alg: how.alg ?? 'ES256', typ: 'JWT' }
      if (how.kid !== null) header.kid = how.kid ?? kid
      const payload = {
        iss: `${url}/auth/v1`,
        aud: 'authenticated',
        role: 'authenticated',
        sub: randomUUID(),
        client_id: randomUUID(),
        scope: 'openid email profile',
        iat: now,
        exp: now + 3600,
        ...claims
      }
      const signed = `${b64(header)}.${b64(payload)}`
      const signature = sign('sha256', Buffer.from(signed), {
        key: how.signedBy ?? privateKey,
        dsaEncoding: 'ieee-p1363'
      })
      return `${signed}.${signature.toString('base64url')}`
    },
    answer(fn, answer) {
      answers.set(fn, answer)
    },
    callsTo(fn, token) {
      return supabase.calls.filter(
        (call) => call.fn === fn && (token === undefined || call.token === token)
      )
    },
    close() {
      return new Promise((resolve) => {
        server.closeAllConnections()
        server.close(() => resolve())
      })
    }
  }
  return supabase
}

/** Points the connector at the made-up Supabase. Call it before importing the connector. */
export function configure(supabase: { url: string } | null): void {
  if (supabase) {
    process.env.SUPABASE_URL = supabase.url
    process.env.SUPABASE_PUBLISHABLE_KEY = KEY
  } else {
    delete process.env.SUPABASE_URL
    delete process.env.SUPABASE_PUBLISHABLE_KEY
  }
  delete process.env.APP_URL
}

type Handler = { fetch(request: Request): Response | Promise<Response> }

export type Reply = {
  status: number
  headers: Headers
  /** The JSON-RPC answer, or the body as it came when the connector answered outside MCP. */
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  body: any
}

async function read(response: Response): Promise<Reply> {
  const text = await response.text()
  let parsed: unknown = text
  if ((response.headers.get('Content-Type') ?? '').includes('text/event-stream')) {
    // The answer is the last message in the stream.
    const messages = text
      .split(/\r?\n\r?\n/)
      .map((event) =>
        event
          .split(/\r?\n/)
          .filter((line) => line.startsWith('data:'))
          .map((line) => line.slice(5).trimStart())
          .join('\n')
      )
      .filter(Boolean)
    parsed = JSON.parse(messages.at(-1) ?? 'null')
  } else if (text) {
    try {
      parsed = JSON.parse(text)
    } catch {
      // A page, not JSON.
    }
  }
  return { status: response.status, headers: response.headers, body: parsed }
}

export const ADDRESS = 'https://mcp.whyspace.app'
let nextId = 1

/** Asks the connector one MCP question, the way Claude and ChatGPT ask today. */
export async function ask(
  connector: Handler,
  token: string | undefined,
  method: string,
  params?: Record<string, unknown>,
  where: { path?: string; headers?: Record<string, string> } = {}
): Promise<Reply> {
  const request = new Request(`${ADDRESS}${where.path ?? '/mcp'}`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json, text/event-stream',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...where.headers
    },
    body: JSON.stringify({ jsonrpc: '2.0', id: nextId++, method, ...(params ? { params } : {}) })
  })
  return read(await connector.fetch(request))
}

export type Used = {
  failed: boolean
  text: string
  /** The tool's answer, or its words when it refused. */
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  value: any
}

/** Calls one of the connector's tools and reads what it answered. */
export async function callTool(
  connector: Handler,
  token: string,
  tool: string,
  args: Record<string, unknown> = {}
): Promise<Used> {
  const reply = await ask(connector, token, 'tools/call', { name: tool, arguments: args })
  if (reply.status !== 200 || !reply.body?.result)
    throw new Error(`${tool} answered ${reply.status}: ${JSON.stringify(reply.body)}`)
  const result = reply.body.result
  const text: string = result.content?.[0]?.text ?? ''
  let value: unknown = text
  try {
    value = JSON.parse(text)
  } catch {
    // A refusal is plain words.
  }
  return { failed: result.isError === true, text, value }
}

/** A plain request, for everything that isn't an MCP question. */
export async function get(handler: Handler, path: string, init: RequestInit = {}): Promise<Reply> {
  return read(await handler.fetch(new Request(`${ADDRESS}${path}`, init)))
}
