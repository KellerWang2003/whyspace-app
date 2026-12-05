// Who an AI tool is, going by where it takes people once they allow it.
//
// Anyone can register a tool with Supabase's sign-in server under any name, "Claude" included, so
// the name alone proves nothing. The address does: only Anthropic answers at claude.ai. The allow
// page (screens/allow-tool.tsx) goes by it, and the database names tools by the same rule
// (private.tool_name in supabase/migrations), so keep the two in step.
import { platform } from './platform'

// The Whyspace connector's address: what Connect adds to an AI tool, or people paste there
// (connector/ in this repository). RENDERER_VITE_MCP_URL points the app at another one, to try a
// connector before it's live.
export const CONNECTOR_URL = import.meta.env.RENDERER_VITE_MCP_URL || 'https://mcp.whyspace.app'

// The allow page's address in the web app. It is Supabase's Authorization Path (Authentication ›
// OAuth Server) and a rewrite in vercel.json, so change the three together.
export const ALLOW_PATH = '/oauth/consent'

// The tools Whyspace connects first, under the names the database gives them once it has checked
// where they take people (private.tool_name in supabase/migrations). `page` is where each one adds
// a connector, and `where` the way from there to pasting its address. `instructions` is the way to
// the instructions it follows in every chat, and `instructionsPage` the page they're on, when it
// has one of its own. In ChatGPT a project with its own instructions follows those instead
// (`projectsReplace`), so the standing line goes there too. (Claude's, OpenAI's and Google's own
// help pages, November and December 2026.)
export type Provider = {
  name: string
  // The app it adds Whyspace in, when that has a name of its own: GitHub Copilot adds it in VS Code.
  app?: string
  // Other names its connections can come in under: an app on your computer names itself, and
  // Whyspace can't check that name (whoIsAsking), so Settings only uses it to put the connection in
  // this tool's row.
  alsoNamed?: string[]
  page: string
  // `page` adds Whyspace in one click, so Connect's button says "Add to <app>", and the address
  // waits behind "Copy the address instead".
  adds?: boolean
  where: string
  instructions: string
  instructionsPage?: string
  projectsReplace: boolean
  // The places its apps run, when each signs in apart (Grok Build). Settings › Connectors shows the
  // tool once, with each place under it and its own Connect (account.tsx).
  places?: Place[]
}

// Where one of a tool's apps runs: on your computer, or on its maker's servers. `label` names it in
// Settings, and `of` in a sentence ("Grok Build's cloud agents"). `page`, `adds` and `where` are
// Connect's, for that place.
export type Place = {
  id: 'computer' | 'cloud'
  label: string
  of: string
  page: string
  adds?: boolean
  where: string
}

// Grok Build's install link (its docs, MCP install links): the page opens Grok Build with Whyspace's
// address filled in. `config` is Whyspace's entry in mcp.json, in base64.
const GROK_BUILD_INSTALL = `https://cursor.com/en-US/install-mcp?name=Whyspace&config=${encodeURIComponent(
  btoa(JSON.stringify({ url: CONNECTOR_URL }))
)}`
// Claude's install link (Claude's connector docs, directory vs custom): it opens Add custom
// connector with Whyspace's name and address filled in, and the person confirms.
const CLAUDE_INSTALL = `https://claude.ai/customize/connectors?modal=add-custom-connector&connectorName=Whyspace&connectorUrl=${encodeURIComponent(
  CONNECTOR_URL
)}`
// VS Code's install link (VS Code's MCP guide): vscode:mcp/install opens Whyspace's details in VS
// Code to add. The desktop app only opens web addresses (src/main/index.ts), so it goes through
// vscode.dev/redirect, which hands it on to VS Code.
const VS_CODE_INSTALL = `https://vscode.dev/redirect?url=${encodeURIComponent(
  `vscode:mcp/install?${encodeURIComponent(
    JSON.stringify({ name: 'Whyspace', type: 'http', url: CONNECTOR_URL })
  )}`
)}`
export const PROVIDERS: Provider[] = [
  {
    name: 'Claude',
    page: CLAUDE_INSTALL,
    adds: true,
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
  },
  // Gemini's custom apps: personal Google accounts, 18 and older, in the US, in English, with
  // History on, and added on the web. Both settings are on the web app's own page, with no address
  // of their own (Google's Gemini Apps Help, December 2026).
  {
    name: 'Gemini',
    page: 'https://gemini.google.com/app',
    where: 'Settings › Connected Apps › Add a custom app',
    instructions: 'Settings › Personal Intelligence › Instructions for Gemini',
    instructionsPage: 'https://gemini.google.com/app',
    projectsReplace: false
  },
  // Grok Build, which was Cursor (Grok Build's docs, December 2026). Its rules live in the app, with
  // no page to open. Its desktop app and its cloud agents sign in apart, both as Grok Build, so each
  // is a connection of its own (Keller, Dec 5). Cloud agents add a server on cursor.com/agents, from
  // the + beside the prompt (Grok Build's staff on its forum, July 2026), and Grok Bot comes back
  // on the same servers, so it counts as the cloud too.
  {
    name: 'Grok Build',
    page: GROK_BUILD_INSTALL,
    adds: true,
    where: 'Customize › MCPs › New MCP Server',
    instructions: 'Customize › Rules › User Rules',
    projectsReplace: false,
    places: [
      {
        id: 'computer',
        label: 'Desktop app',
        of: 'desktop app',
        page: GROK_BUILD_INSTALL,
        adds: true,
        where: 'Customize › MCPs › New MCP Server'
      },
      {
        id: 'cloud',
        label: 'Cloud agents',
        of: 'cloud agents',
        page: 'https://cursor.com/agents',
        where: 'Cloud agents › + › MCP Servers › Add MCP'
      }
    ]
  },
  // GitHub Copilot, in VS Code (VS Code's MCP guide and custom instructions docs, December 2026).
  // VS Code signs in from your computer (127.0.0.1), so it connects as an app there, under the name
  // it registers.
  {
    name: 'GitHub Copilot',
    app: 'VS Code',
    alsoNamed: ['Visual Studio Code', 'Visual Studio Code - Insiders'],
    page: VS_CODE_INSTALL,
    adds: true,
    where: 'Command Palette › MCP: Add Server › HTTP',
    instructions: 'Chat: Open Customizations › Instructions › User',
    projectsReplace: false
  }
]

/** One of a tool's places, as Connect shows it: the tool, with that place's page and way there. */
export const atPlace = (provider: Provider, place: Place): Provider => ({
  ...provider,
  page: place.page,
  adds: place.adds,
  where: place.where
})

/** The address a tool sends people back to, without the answer added to it. note_tool_address in
 *  supabase/migrations keeps addresses the same way, so the two compare. */
export const addressOf = (url: string): string => url.split('#')[0].split('?')[0]

/** Which place a connection is in, by the address the allow page noted for it: its maker's servers
 *  for a web address, your computer for anything else, and when none was noted. */
export const placeOf = (backTo: string | null | undefined): Place['id'] =>
  backTo?.startsWith('https://') ? 'cloud' : 'computer'

/** One of the first tools, by the name the database checked. */
export const providerNamed = (name: string): Provider | undefined =>
  PROVIDERS.find((p) => p.name === name)

/** The tool a connection belongs in on Settings › Connectors: by the name the database checked, or
 *  one its app gives itself (`alsoNamed`). */
export const providerOf = (name: string): Provider | undefined =>
  providerNamed(name) ?? PROVIDERS.find((p) => p.alsoNamed?.includes(name))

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

// A tool Whyspace knows, when the browser came here from its website: the browser names the page it
// came from, and Supabase's sign-in server passes it along. Signing in names the tool for sure,
// since only then can the request be read. Until then this is only a hint, for the words on
// sign-in, and anything else, like an app that opened the browser, names no one.
function sentBy(): string | undefined {
  const came = whoIsAsking(document.referrer)
  if (came.from === 'maker') return came.name
  // Grok Build's cloud agents send people here from its website, not from its sign-in address.
  try {
    return SENT_FROM.get(new URL(document.referrer).hostname.toLowerCase())
  } catch {
    return undefined
  }
}
const SENT_FROM = new Map([
  ['cursor.com', 'Grok Build'],
  ['www.cursor.com', 'Grok Build']
])

// The tools Whyspace knows by their maker's own address. A host its maker keeps for itself counts
// whole. A host its maker shares with other products counts only at `paths`, the ones that lead to
// that tool, matched on the whole path. private.tool_name in supabase/migrations (through
// private.address_maker) names tools by the same rules, so keep the two in step.
type Maker = { host: string; paths?: RegExp[]; name: string; maker: string }
const MAKERS: Maker[] = [
  { host: 'claude.ai', name: 'Claude', maker: 'Anthropic' },
  { host: 'claude.com', name: 'Claude', maker: 'Anthropic' },
  { host: 'chatgpt.com', name: 'ChatGPT', maker: 'OpenAI' },
  { host: 'chat.openai.com', name: 'ChatGPT', maker: 'OpenAI' },
  // Google's sign-in relay passes /r/<id> on to the Google Cloud project with that id, for any
  // Google product. Gemini's custom apps come back at user_bound_custom-mcp-<id>-<host>, one per
  // person and connector, and no Cloud project's id can hold an underscore, so only Gemini answers
  // there (Google's MCP sign-in guide, and Gemini's own registrations, December 2026).
  {
    host: 'oauth-redirect.googleusercontent.com',
    paths: [/^\/r\/user_bound_custom-mcp-[A-Za-z0-9._~-]+$/],
    name: 'Gemini',
    maker: 'Google'
  },
  // Grok Build, which was Cursor until November 30, 2026: its cloud agents and Grok Bot come back
  // on cursor.com, at these two paths only.
  {
    host: 'www.cursor.com',
    paths: [/^\/agents\/mcp\/oauth\/callback$/, /^\/bot\/mcp\/oauth\/callback$/],
    name: 'Grok Build',
    maker: 'SpaceXSI'
  }
]

/** The tools Whyspace knows by their maker's address, each once, in the order above. */
export const KNOWN_TOOLS = [...new Set(MAKERS.map((m) => m.name))]

/** Those tools in words, like "Claude, ChatGPT and Gemini". */
export const KNOWN_TOOLS_TEXT =
  KNOWN_TOOLS.length > 1
    ? `${KNOWN_TOOLS.slice(0, -1).join(', ')} and ${KNOWN_TOOLS[KNOWN_TOOLS.length - 1]}`
    : KNOWN_TOOLS.join('')

// The maker an address belongs to: its host, and its path where the host is shared.
const makerAt = (url: URL): Maker | undefined =>
  MAKERS.find(
    (m) =>
      m.host === url.hostname.toLowerCase() &&
      (!m.paths || m.paths.some((path) => path.test(url.pathname)))
  )

// An address on the person's own computer: only an app running there can receive what's sent to it.
const THIS_COMPUTER = new Set(['localhost', '127.0.0.1', '[::1]'])

// Where a known tool's desktop app takes people back: on this computer too, so Whyspace still can't
// check who answers there, but the address is that tool's own, so it goes by the tool's name rather
// than the one the app registered. Grok Build's desktop app registers these (its docs and its client
// metadata document, December 2026), and the database names it by them (private.tool_name).
const DESKTOP_APPS = new Map([
  ['http://localhost:8787/callback', 'Grok Build'],
  ['http://127.0.0.1:8787/callback', 'Grok Build'],
  ['cursor://anysphere.cursor-mcp/oauth/callback', 'Grok Build']
])

export type Asking =
  // A tool Whyspace knows, like Claude or Gemini, at its maker's own address (MAKERS).
  | { from: 'maker'; name: string; maker: string }
  // An app on this computer, like Claude Code. Whyspace can't check its name, so it never gets to
  // call itself by a known tool's name, unless it comes back at that tool's own desktop address
  // (DESKTOP_APPS).
  | { from: 'this-computer'; name: string }
  // Anywhere else. Whyspace doesn't connect it.
  | { from: 'elsewhere'; where: string }

// What the database calls a tool it can't name (private.tool_name).
export const UNNAMED_TOOL = 'AI tool'

// The name a tool gave itself, made safe to show: no invisible characters, one line, 40 letters,
// and never the name of a tool Whyspace knows by its address (KNOWN_TOOLS).
function ownName(registered: string): string {
  const name = registered.replace(/\p{C}/gu, '').replace(/\s+/g, ' ').trim().slice(0, 40).trim()
  const taken = KNOWN_TOOLS.some((known) => known.toLowerCase() === name.toLowerCase())
  return name === '' || taken ? UNNAMED_TOOL : name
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
  const maker = makerAt(url)
  if (maker && url.protocol === 'https:' && !url.username && !url.password)
    return { from: 'maker', name: maker.name, maker: maker.maker }
  const desktop = DESKTOP_APPS.get(`${url.protocol}//${url.host}${url.pathname}`)
  if (desktop && !url.username && !url.password) return { from: 'this-computer', name: desktop }
  if (web && THIS_COMPUTER.has(host)) return { from: 'this-computer', name: ownName(registered) }
  return { from: 'elsewhere', where: web && url.host ? url.host : `${url.protocol}//` }
}

/** Whether an address Supabase hands back still leads to the tool the person was shown. */
export function leadsTo(address: string, asking: Asking): boolean {
  const now = whoIsAsking(address)
  if (now.from === 'elsewhere' || now.from !== asking.from) return false
  return now.from !== 'maker' || (asking.from === 'maker' && now.name === asking.name)
}
