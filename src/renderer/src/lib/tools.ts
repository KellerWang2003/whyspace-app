// Who an AI tool is, going by where it takes people once they allow it.
//
// Anyone can register a tool with Supabase's sign-in server under any name, "Claude" included, so
// the name alone proves nothing. The address does: only Anthropic answers at claude.ai. The allow
// page (screens/allow-tool.tsx) goes by it, and the database names tools by the same rule
// (private.tool_name in supabase/migrations), so keep the two in step.
import { platform } from './platform'

// The Whyspace connector's address: what people paste into Claude or ChatGPT to add Whyspace
// (connector/ in this repository). RENDERER_VITE_MCP_URL points the app at another one, to try a
// connector before it's live.
export const CONNECTOR_URL = import.meta.env.RENDERER_VITE_MCP_URL || 'https://mcp.whyspace.app'

// The allow page's address in the web app. It is Supabase's Authorization Path (Authentication ›
// OAuth Server) and a rewrite in vercel.json, so change the three together.
export const ALLOW_PATH = '/oauth/consent'

// The tools Whyspace connects first, under the names the database gives them once it has checked
// where they take people (private.tool_name in supabase/migrations). `page` is where each one adds
// a connector, and `where` the way from there to pasting its address. `instructionsPage` is where
// it keeps the instructions it follows in every chat, and `instructions` the way there. In ChatGPT
// a project with its own instructions follows those instead (`projectsReplace`), so the standing
// line goes there too. (Claude's and OpenAI's own help pages, November 2026.)
export type Provider = {
  name: string
  page: string
  where: string
  instructions: string
  instructionsPage: string
  projectsReplace: boolean
}
export const PROVIDERS: Provider[] = [
  {
    name: 'Claude',
    page: 'https://claude.ai/customize/connectors',
    where: 'Customize › Connectors › Add custom connector',
    instructions: 'Settings › Your Claude › Instructions',
    instructionsPage: 'https://claude.ai/settings',
    projectsReplace: false
  },
  {
    name: 'ChatGPT',
    page: 'https://chatgpt.com/plugins',
    where: 'Plugins › + › Add custom MCP server',
    instructions: 'Settings › Personalization › Custom instructions',
    instructionsPage: 'https://chatgpt.com/#settings/Personalization',
    projectsReplace: true
  }
]

/** One of the first tools, by the name the database checked. */
export const providerNamed = (name: string): Provider | undefined =>
  PROVIDERS.find((p) => p.name === name)

/** The request in the address, when the address is the allow page. `id` is null when the link
 *  carries none that could be one. `tool` is the tool that sent the browser here, when it can tell
 *  (sentBy). */
export function allowRequest(): { id: string | null; tool?: string } | null {
  if (platform.kind !== 'web') return null
  if (window.location.pathname.replace(/\/+$/, '') !== ALLOW_PATH) return null
  const raw = new URLSearchParams(window.location.search).get('authorization_id')
  // The id comes from a link anyone can write, and the Supabase library puts it into a request's
  // path as it is. Escaped, it can only ever name a request.
  const usable = raw && raw.length <= 200 && !/^\.+$/.test(raw)
  return { id: usable ? encodeURIComponent(raw) : null, tool: sentBy() }
}

// Claude or ChatGPT, when the browser came here from its website: the browser names the page it
// came from, and Supabase's sign-in server passes it along. Signing in names the tool for sure,
// since only then can the request be read. Until then this is only a hint, for the words on
// sign-in, and anything else, like an app that opened the browser, names no one.
function sentBy(): string | undefined {
  const came = whoIsAsking(document.referrer)
  return came.from === 'maker' ? came.name : undefined
}

const MAKERS = new Map([
  ['claude.ai', { name: 'Claude', maker: 'Anthropic' }],
  ['claude.com', { name: 'Claude', maker: 'Anthropic' }],
  ['chatgpt.com', { name: 'ChatGPT', maker: 'OpenAI' }],
  ['chat.openai.com', { name: 'ChatGPT', maker: 'OpenAI' }]
])

// An address on the person's own computer: only an app running there can receive what's sent to it.
const THIS_COMPUTER = new Set(['localhost', '127.0.0.1', '[::1]'])

export type Asking =
  // Claude or ChatGPT, at its maker's own address.
  | { from: 'maker'; name: string; maker: string }
  // An app on this computer, like Claude Code. Whyspace can't check its name, so it never gets to
  // call itself Claude or ChatGPT.
  | { from: 'this-computer'; name: string }
  // Anywhere else. Whyspace doesn't connect it.
  | { from: 'elsewhere'; where: string }

// What the database calls a tool it can't name (private.tool_name).
export const UNNAMED_TOOL = 'AI tool'

// The name a tool gave itself, made safe to show: no invisible characters, one line, 40 letters,
// and never one of the two names that belong to someone else.
function ownName(registered: string): string {
  const name = registered.replace(/\p{C}/gu, '').replace(/\s+/g, ' ').trim().slice(0, 40).trim()
  return ['', 'claude', 'chatgpt'].includes(name.toLowerCase()) ? UNNAMED_TOOL : name
}

/** Who is asking, from the address the tool takes people back to and the name it registered. */
export function whoIsAsking(backTo: string, registered = ''): Asking {
  let url: URL
  try {
    url = new URL(backTo)
  } catch {
    return { from: 'elsewhere', where: 'an address Whyspace can’t read' }
  }
  const host = url.hostname.toLowerCase()
  const web = url.protocol === 'https:' || url.protocol === 'http:'
  const maker = MAKERS.get(host)
  if (maker && url.protocol === 'https:' && !url.username && !url.password)
    return { from: 'maker', ...maker }
  if (web && THIS_COMPUTER.has(host)) return { from: 'this-computer', name: ownName(registered) }
  return { from: 'elsewhere', where: web && url.host ? url.host : `${url.protocol}//` }
}

/** Whether an address Supabase hands back still leads to the tool the person was shown. */
export function leadsTo(address: string, asking: Asking): boolean {
  const now = whoIsAsking(address)
  if (now.from === 'elsewhere' || now.from !== asking.from) return false
  return now.from !== 'maker' || (asking.from === 'maker' && now.name === asking.name)
}
