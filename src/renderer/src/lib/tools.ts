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
  // Other names its connections can come in under: another app of the same company (Grok Build
  // under Grok), or an app on your computer that names itself, which Whyspace can't check
  // (whoIsAsking), so Settings only uses it to put the connection in this tool's row.
  alsoNamed?: string[]
  page: string
  // `page` adds Whyspace in one click, so Connect's button says "Add to <app>", and the address
  // waits behind "Copy the address instead".
  adds?: boolean
  where: string
  instructions: string
  instructionsPage?: string
  projectsReplace: boolean
  // The company's apps, when each signs in apart (Grok: grok.com, Grok Build's desktop app and its
  // cloud agents). Settings › Connectors shows the company once, with each app under it and its own
  // Connect (account.tsx). One row per company (Keller, Dec 5).
  places?: Place[]
}

// One of a company's apps that signs in apart: on the web, on your computer, or on its maker's
// servers. `label` names it under the company in Settings, `title` in Connect's and Manage's titles,
// and `app` is the app Whyspace is added in, whose logo shows. `has` says which connections are in
// it. The rest is Connect's, for that app, over the company's own: a `command` to run in a terminal
// takes the place of a page to open.
export type Place = {
  id: 'web' | 'computer' | 'cloud' | 'terminal'
  label: string
  title: string
  app: string
  has: (tool: { name: string; back_to?: string | null }) => boolean
  page: string
  adds?: boolean
  where: string
  command?: string
  instructions?: string
  instructionsPage?: string
  projectsReplace?: boolean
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
// Where a connection came back to, as the allow page noted it (note_tool_address): a web address
// for an app on its maker's servers, anything else for one on your computer, and nothing when it
// wasn't noted.
const onWeb = (backTo?: string | null): boolean => !!backTo?.startsWith('https://')
const hostOf = (backTo?: string | null): string => {
  try {
    return backTo ? new URL(backTo).hostname.toLowerCase() : ''
  } catch {
    return ''
  }
}
// Grok's three apps, by where a connection came back to: grok.com, its maker's other servers (Grok
// Build's cloud agents and Grok Bot), or your computer. One named Grok whose address wasn't noted
// can only be grok.com's. Every connection is in exactly one of them.
type Back = { name: string; back_to?: string | null }
const onGrokCom = (t: Back): boolean =>
  (onWeb(t.back_to) && hostOf(t.back_to) === 'grok.com') || (t.name === 'Grok' && !t.back_to)
const onGrokCloud = (t: Back): boolean => onWeb(t.back_to) && hostOf(t.back_to) !== 'grok.com'

// Codex signs in from your computer (127.0.0.1), so it connects as an app there, under the name it
// registers. These are the names it may give itself; Settings puts them under ChatGPT.
export const CODEX_NAMES = ['Codex', 'Codex CLI', 'OpenAI Codex']
// Codex adds a server from the terminal, then signs in to it (OpenAI's Codex MCP docs, December
// 2026). Its desktop app and editor extension read the same settings.
const CODEX_COMMAND = `codex mcp add whyspace --url ${CONNECTOR_URL} && codex mcp login whyspace`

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
  // ChatGPT, and Codex under it: chatgpt.com and its apps share one connection, and Codex signs in
  // apart, from your computer.
  {
    name: 'ChatGPT',
    alsoNamed: CODEX_NAMES,
    page: 'https://chatgpt.com/plugins',
    where: 'Plugins › + › Add custom MCP server',
    instructions: 'Settings › Personalization › Custom instructions',
    instructionsPage: 'https://chatgpt.com/#settings/Personalization',
    projectsReplace: true,
    places: [
      {
        id: 'web',
        label: 'chatgpt.com',
        title: 'ChatGPT',
        app: 'ChatGPT',
        has: (t) => t.name === 'ChatGPT',
        page: 'https://chatgpt.com/plugins',
        where: 'Plugins › + › Add custom MCP server'
      },
      {
        id: 'terminal',
        label: 'Codex',
        title: 'Codex',
        app: 'Codex',
        has: (t) => CODEX_NAMES.includes(t.name),
        page: 'https://developers.openai.com/codex/mcp',
        where: 'a terminal',
        command: CODEX_COMMAND,
        instructions: '~/.codex/AGENTS.md',
        projectsReplace: false
      }
    ]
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
  // Grok, and Grok Build under it: one company, SpaceXAI. grok.com adds a connector under
  // grok.com/connectors (its help pages, December 2026). Grok Build, which was Cursor, signs in apart
  // from its desktop app and from its cloud agents, both as Grok Build (Keller, Dec 5). Its rules
  // live in the app, with no page to open. Cloud agents add a server on cursor.com/agents, from the
  // + beside the prompt (Grok Build's staff on its forum, July 2026), and Grok Bot comes back on the
  // same servers, so it counts as the cloud too. Which app a connection is in goes by where it came
  // back to, since grok.com and Grok Build may share a registration.
  {
    name: 'Grok',
    alsoNamed: ['Grok Build'],
    page: 'https://grok.com/connectors',
    where: 'Connectors › New Connector › Custom',
    instructions: 'Settings › Customize › Custom Instructions',
    projectsReplace: false,
    places: [
      {
        id: 'web',
        label: 'grok.com',
        title: 'Grok',
        app: 'Grok',
        has: onGrokCom,
        page: 'https://grok.com/connectors',
        where: 'Connectors › New Connector › Custom'
      },
      {
        id: 'computer',
        label: 'Grok Build app',
        title: 'Grok Build’s desktop app',
        app: 'Grok Build',
        has: (t) => !onGrokCom(t) && !onGrokCloud(t),
        page: GROK_BUILD_INSTALL,
        adds: true,
        where: 'Customize › MCPs › New MCP Server',
        instructions: 'Customize › Rules › User Rules'
      },
      {
        id: 'cloud',
        label: 'Grok Build cloud agents',
        title: 'Grok Build’s cloud agents',
        app: 'Grok Build',
        has: onGrokCloud,
        page: 'https://cursor.com/agents',
        where: 'Cloud agents › + › MCP Servers › Add MCP',
        instructions: 'Customize › Rules › User Rules'
      }
    ]
  },
  // Perplexity's custom connectors: Pro, Max or Enterprise, and in an organization only once its
  // admin lets members add them (Perplexity's help center, December 2026).
  {
    name: 'Perplexity',
    page: 'https://www.perplexity.ai/computer/plugins',
    where: 'Plugins › Add custom › Add MCP connector › Remote',
    instructions: 'Settings › Personalization › Custom instructions',
    instructionsPage: 'https://www.perplexity.ai/account/details',
    projectsReplace: false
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

/** One of a company's apps, as Connect shows it: the company, with that app's way there. */
export const atPlace = (provider: Provider, place: Place): Provider => ({
  ...provider,
  app: place.app,
  page: place.page,
  adds: place.adds,
  where: place.where,
  instructions: place.instructions ?? provider.instructions,
  instructionsPage: place.instructions ? place.instructionsPage : provider.instructionsPage,
  projectsReplace: place.projectsReplace ?? provider.projectsReplace
})

/** The address a tool sends people back to, without the answer added to it. note_tool_address in
 *  supabase/migrations keeps addresses the same way, so the two compare. */
export const addressOf = (url: string): string => url.split('#')[0].split('?')[0]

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
  // Grok Build's cloud agents, grok.com and Perplexity send people here from their websites, not
  // from their sign-in addresses.
  try {
    return SENT_FROM.get(new URL(document.referrer).hostname.toLowerCase())
  } catch {
    return undefined
  }
}
const SENT_FROM = new Map([
  ['cursor.com', 'Grok Build'],
  ['www.cursor.com', 'Grok Build'],
  ['grok.com', 'Grok'],
  ['www.perplexity.ai', 'Perplexity'],
  ['perplexity.ai', 'Perplexity'],
  ['enterprise.perplexity.ai', 'Perplexity']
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
    maker: 'SpaceXAI'
  },
  // Grok on grok.com: its connectors come back to this one page, with its trailing slash (servers
  // that let Grok in, November 2026).
  {
    host: 'grok.com',
    paths: [/^\/connectors-oauth-exchange-code\/$/],
    name: 'Grok',
    maker: 'SpaceXAI'
  },
  // Perplexity's custom connectors come back here, and on its enterprise host for organizations
  // there (Perplexity's help center, December 2026).
  {
    host: 'www.perplexity.ai',
    paths: [/^\/rest\/connections\/oauth_callback$/],
    name: 'Perplexity',
    maker: 'Perplexity'
  },
  {
    host: 'enterprise.perplexity.ai',
    paths: [/^\/rest\/connections\/oauth_callback$/],
    name: 'Perplexity',
    maker: 'Perplexity'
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
