// Before the connector's Vercel project has its two settings, it says so and reaches for nothing.
import assert from 'node:assert/strict'
import { it } from 'node:test'
import { ask, configure, get } from './helpers.js'

configure(null)
const { default: connector } = await import('../api/mcp.js')
const { default: resource } = await import('../api/resource.js')
const { problemWith } = await import('../src/env.js')

it('says it is not set up yet, to tools and to people', async () => {
  const tool = await ask(connector, 'any-token', 'tools/list')
  assert.equal(tool.status, 503)
  assert.equal(tool.body.error, 'not_set_up')
  assert.match(tool.body.error_description, /SUPABASE_URL and SUPABASE_PUBLISHABLE_KEY/)

  const page = await get(connector, '/', { headers: { Accept: 'text/html' } })
  assert.equal(page.status, 503)
  assert.match(page.body, /<h1>The connector isn't set up yet\.<\/h1>/)

  assert.equal((await get(resource, '/.well-known/oauth-protected-resource')).status, 503)
})

it('only runs on the publishable key', () => {
  const url = 'https://your-project-ref.supabase.co'
  assert.equal(problemWith(url, 'sb_publishable_abc'), null)
  assert.match(problemWith(url, '') ?? '', /Add SUPABASE_URL and SUPABASE_PUBLISHABLE_KEY/)
  assert.match(problemWith('', 'sb_publishable_abc') ?? '', /Add SUPABASE_URL/)
  assert.match(problemWith(url, 'sb_secret_abc') ?? '', /That is the secret key/)

  // The older keys are tokens: the anon one is public, the service_role one is the secret key.
  const old = (role: string): string =>
    `eyJhbGciOiJIUzI1NiJ9.${Buffer.from(JSON.stringify({ role })).toString('base64url')}.sig`
  assert.equal(problemWith(url, old('anon')), null)
  assert.match(problemWith(url, old('service_role')) ?? '', /That is the secret key/)

  assert.match(problemWith(`${url}/rest/v1`, 'sb_publishable_abc') ?? '', /project address alone/)
})
