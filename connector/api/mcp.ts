// The connector's address: https://mcp.whyspace.app. AI tools like Claude and ChatGPT talk MCP to
// it, each with the token its member allowed on Whyspace's sign-in page. A person who opens the
// address in a browser gets a page that says what it is.
import type { AuthInfo } from '@modelcontextprotocol/server'
import { getPublicOrigin, withMcpAuth } from 'mcp-handler'
import { configProblem } from '../src/env.js'
import { statusPage } from '../src/page.js'
import { mcp } from '../src/server.js'
import { Refusal, identify } from '../src/whyspace.js'

// AI tools call from their own servers, and every request needs a token, so any page may ask.
const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Expose-Headers': 'WWW-Authenticate, Mcp-Session-Id, Mcp-Protocol-Version'
}

const json = (status: number, body: unknown, headers: Record<string, string> = {}): Response =>
  new Response(JSON.stringify(body), {
    status,
    headers: {
      ...cors,
      'Content-Type': 'application/json',
      'Cache-Control': 'no-store',
      ...headers
    }
  })

function preflight(request: Request): Response {
  return new Response(null, {
    status: 204,
    headers: {
      ...cors,
      'Access-Control-Allow-Methods': 'GET, POST, DELETE, OPTIONS',
      'Access-Control-Allow-Headers':
        request.headers.get('Access-Control-Request-Headers') ??
        'Authorization, Content-Type, Accept, Mcp-Protocol-Version, Mcp-Session-Id, Last-Event-ID',
      'Access-Control-Max-Age': '86400'
    }
  })
}

function bearerOf(request: Request): string | undefined {
  const [type, token] = (request.headers.get('Authorization') ?? '').split(' ')
  return type?.toLowerCase() === 'bearer' && token ? token : undefined
}

// Who each request is from, worked out before the MCP handler runs.
const askers = new WeakMap<Request, AuthInfo | undefined>()

export default {
  async fetch(request: Request): Promise<Response> {
    const path = new URL(request.url).pathname.replace(/\/+$/, '')
    // People type the address with or without /mcp. Both work, and nothing else is here.
    if (path !== '' && path !== '/mcp') return json(404, { error: 'not_found' })

    if (request.method === 'OPTIONS') return preflight(request)
    const browsing =
      (request.method === 'GET' || request.method === 'HEAD') &&
      (request.headers.get('Accept') ?? '').includes('text/html')
    if (browsing) return statusPage(configProblem, getPublicOrigin(request))
    if (configProblem) return json(503, { error: 'not_set_up', error_description: configProblem })

    try {
      const who = await identify(bearerOf(request))
      askers.set(
        request,
        who
          ? {
              token: who.token,
              clientId: who.clientId,
              scopes: who.scopes,
              expiresAt: who.expiresAt,
              extra: { userId: who.userId, tool: who.tool, name: who.name }
            }
          : undefined
      )
    } catch (e) {
      // Whyspace is down, which isn't the tool's fault: don't make it connect again.
      const message = e instanceof Refusal ? e.message : "Whyspace can't be reached right now."
      if (!(e instanceof Refusal)) console.error('connector: could not check a request', e)
      return json(
        503,
        { error: 'temporarily_unavailable', error_description: message },
        { 'Retry-After': '5' }
      )
    }

    // Without a working token the answer is 401, with where the tool finds Whyspace's sign-in.
    const guarded = withMcpAuth(mcp, (req) => askers.get(req), {
      required: true,
      resourceMetadataPath: `/.well-known/oauth-protected-resource${path}`
    })
    const response = await guarded(request)
    const headers = new Headers(response.headers)
    for (const [name, value] of Object.entries(cors)) headers.set(name, value)
    return new Response(response.body, {
      status: response.status,
      statusText: response.statusText,
      headers
    })
  }
}
