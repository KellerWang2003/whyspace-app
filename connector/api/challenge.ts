// OpenAI's plugin directory proves Whyspace owns mcp.whyspace.app by reading a token it gave us
// at /.well-known/openai-apps-challenge. The token isn't secret, it only has to match: it lives
// in the OPENAI_APPS_CHALLENGE setting on the connector's Vercel project, and the page answers
// 404 until it's set.
const token = (): string => (process.env.OPENAI_APPS_CHALLENGE ?? '').trim()

export default {
  fetch(): Response {
    const value = token()
    if (!value) return new Response('Not found', { status: 404 })
    return new Response(value, {
      headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' }
    })
  }
}
