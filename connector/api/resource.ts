// Where an AI tool learns how to sign in: Whyspace's sign-in server is Supabase's (RFC 9728,
// OAuth protected resource metadata). The tool reads this after its first request gets a 401.
import {
  generateProtectedResourceMetadata,
  getPublicOrigin,
  metadataCorsOptionsRequestHandler
} from 'mcp-handler'
import { AUTH_SERVER, configProblem } from '../src/env.js'

const preflight = metadataCorsOptionsRequestHandler()
const WELL_KNOWN = '/.well-known/oauth-protected-resource'

export default {
  fetch(request: Request): Response {
    if (request.method === 'OPTIONS') return preflight()
    const headers = {
      'Access-Control-Allow-Origin': '*',
      'Content-Type': 'application/json'
    }
    if (configProblem)
      return new Response(
        JSON.stringify({ error: 'not_set_up', error_description: configProblem }),
        {
          status: 503,
          headers: { ...headers, 'Cache-Control': 'no-store' }
        }
      )
    // The address the tool connected to: the connector's own, with /mcp when the tool used it.
    const path = new URL(request.url).pathname.replace(/\/+$/, '')
    const suffix = path.startsWith(WELL_KNOWN) ? path.slice(WELL_KNOWN.length) : ''
    const metadata = generateProtectedResourceMetadata({
      authServerUrls: [AUTH_SERVER],
      resourceUrl: `${getPublicOrigin(request)}${suffix === '/mcp' ? suffix : ''}`,
      additionalMetadata: { resource_name: 'Whyspace', bearer_methods_supported: ['header'] }
    })
    return new Response(JSON.stringify(metadata), {
      headers: { ...headers, 'Cache-Control': 'max-age=3600' }
    })
  }
}
