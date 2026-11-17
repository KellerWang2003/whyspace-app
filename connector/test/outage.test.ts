// When Supabase can't be reached, a connected tool is told to try again. It is never told to
// connect again: its token is fine, and sending the member back through sign-in would fix nothing.
import assert from 'node:assert/strict'
import { after, it } from 'node:test'
import { ask, callTool, configure, startSupabase } from './helpers.js'

const supabase = await startSupabase()
configure(supabase)
supabase.answer('connector_hello', () => ({ tool: 'Claude', name: 'Keller', email_owed: true }))
supabase.answer('connector_projects', () => ({ projects: [] }))
const { default: connector } = await import('../api/mcp.js')

after(() => supabase.close())

it('says try again while the signing keys cannot be read, then lets the tool in', async (t) => {
  t.mock.method(console, 'error', () => {})
  const token = supabase.token()
  for (const trouble of ['gone', 'broken'] as const) {
    supabase.trouble = trouble
    const reply = await ask(connector, token, 'tools/list')
    assert.equal(reply.status, 503, trouble)
    assert.equal(reply.headers.get('Retry-After'), '5')
    assert.equal(reply.headers.get('WWW-Authenticate'), null)
    assert.deepEqual(reply.body, {
      error: 'temporarily_unavailable',
      error_description: "Whyspace can't be reached right now. Try again in a moment."
    })
  }
  supabase.trouble = null
  assert.equal((await ask(connector, token, 'tools/list')).status, 200)
})

it('says try again while the database cannot be reached', async (t) => {
  t.mock.method(console, 'error', () => {})
  // A tool the connector hasn't met, so it has to ask the database about it.
  const stranger = supabase.token()
  supabase.trouble = 'gone'
  assert.equal((await ask(connector, stranger, 'tools/list')).status, 503)
  supabase.trouble = 'broken'
  assert.equal((await ask(connector, stranger, 'tools/list')).status, 503)
  supabase.trouble = null
  assert.equal((await ask(connector, stranger, 'tools/list')).status, 200)
})

it('says so in the tool when the database goes away mid-chat', async () => {
  const token = supabase.token()
  assert.equal((await callTool(connector, token, 'list_projects')).failed, false)
  supabase.trouble = 'gone'
  const answer = await callTool(connector, token, 'list_projects')
  supabase.trouble = null
  assert.equal(answer.failed, true)
  assert.equal(answer.text, "Whyspace can't be reached right now. Try again in a moment.")
})

it('lets the tool in even when the email function is away', async (t) => {
  const logged = t.mock.method(console, 'error', () => {})
  const token = supabase.token()
  const real = globalThis.fetch
  t.mock.method(globalThis, 'fetch', (input: string | URL | Request, init?: RequestInit) =>
    String(input instanceof Request ? input.url : input).includes('/functions/v1/')
      ? Promise.reject(new TypeError('fetch failed'))
      : real(input, init)
  )
  assert.equal((await ask(connector, token, 'tools/list')).status, 200)
  assert.equal(logged.mock.callCount(), 1)
})
