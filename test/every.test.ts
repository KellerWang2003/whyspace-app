// Run with `npm test`. Checks that a list longer than one page comes back whole and in order.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { every } from '../src/renderer/src/lib/every.ts'

type Row = { id: number }

type Answer = { data: Row[] | null; error: { message: string; code?: string } | null }
type Query = { order(column: string): Query; range(from: number, to: number): Promise<Answer> }
type Call = { from: number; to: number; order: string[] }

// A stand-in for a Supabase query over `count` rows, which hands back `cap` rows a request at most.
function table(count: number, cap = 1000, failAt = -1): { read: () => Query; calls: Call[] } {
  const calls: Call[] = []
  const read = (): Query => {
    const order: string[] = []
    const query: Query = {
      order(column) {
        order.push(column)
        return query
      },
      async range(from, to) {
        calls.push({ from, to, order })
        if (calls.length - 1 === failAt) return { data: null, error: { message: 'no', code: 'X' } }
        const rows: Row[] = []
        for (let id = from; id <= Math.min(to, count - 1, from + cap - 1); id++) rows.push({ id })
        return { data: rows, error: null }
      }
    }
    return query
  }
  return { read, calls }
}

test('a short list takes one request', async () => {
  const t = table(323)
  const { data, error } = await every(t.read)
  assert.equal(error, null)
  assert.equal(data?.length, 323)
  assert.equal(t.calls.length, 1)
  assert.deepEqual(t.calls[0].order, ['id'])
})

test('a long list comes back whole, in order', async () => {
  const t = table(2500)
  const { data } = await every(t.read)
  assert.equal(data?.length, 2500)
  assert.deepEqual(
    data?.map((r) => r.id),
    Array.from({ length: 2500 }, (_, i) => i)
  )
  assert.deepEqual(
    t.calls.map((c) => [c.from, c.to]),
    [
      [0, 999],
      [1000, 1999],
      [2000, 2999]
    ]
  )
})

test('a list of exactly one page asks once more and stops', async () => {
  const t = table(1000)
  const { data } = await every(t.read)
  assert.equal(data?.length, 1000)
  assert.equal(t.calls.length, 2)
})

test('a table with a key of two columns is ordered by both', async () => {
  const t = table(5)
  await every(t.read, 'chat_id', 'profile_id')
  assert.deepEqual(t.calls[0].order, ['chat_id', 'profile_id'])
})

test('an error on a later page fails the whole read', async () => {
  const t = table(2500, 1000, 1)
  const { data, error } = await every(t.read)
  assert.equal(data, null)
  assert.equal(error?.message, 'no')
})
