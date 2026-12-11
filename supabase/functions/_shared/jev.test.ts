// Checks for the door to Jev, with a made-up Jev and a made-up ledger. Run them with Node:
//   node --test "supabase/functions/_shared/jev.test.ts"
// They check what happens around a request: when Jev is off or may not spend, what is logged and at
// what price, and that a failure only ever means "read with Claude instead". Whether Jev reads
// well is what the round 2 tests are for.

import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { Ledger, UsageRow } from './claude.ts'
import type { Room } from './credits.ts'
import { JEV_MODEL, jev, pickOf, yesOf, type JevRequest } from './jev.ts'

const request: JevRequest = {
  job: 'clash',
  promptVersion: 'jev-clash-3',
  state: { new_decision: { title: 'Use teal buttons' } },
  questions: { d1: { type: 'noul', instructions: 'Does it go against decided decision 1?' } },
  run: 'run-1'
}

function ledger(o: { on?: boolean; room?: Room; fails?: boolean } = {}): {
  ledger: Ledger
  rows: UsageRow[]
} {
  const rows: UsageRow[] = []
  return {
    rows,
    ledger: {
      aiOn: async () => {
        if (o.fails) throw new Error('no database')
        return o.on ?? true
      },
      room: async () => o.room ?? 'fine',
      log: async (row) => {
        rows.push(row)
        return 'usage-1'
      }
    }
  }
}

// A made-up Jev: answers with what it's given, and keeps what it was sent.
function typesafe(
  status: number,
  body: unknown
): {
  fetcher: (url: string, init: RequestInit) => Promise<Response>
  sent: { url: string; init: RequestInit }[]
} {
  const sent: { url: string; init: RequestInit }[] = []
  return {
    sent,
    fetcher: async (url, init) => {
      sent.push({ url, init })
      return new Response(JSON.stringify(body), { status })
    }
  }
}

const answered = {
  model: JEV_MODEL,
  answers: { d1: { type: 'noul', noul: 0.04 } },
  usage: { input_tokens: 2581, output_tokens: 1 }
}

test('without the key Jev is off: nothing is sent and nothing is logged', async () => {
  const { ledger: l, rows } = ledger()
  const j = typesafe(200, answered)
  assert.equal(await jev(request, l, j.fetcher, null), null)
  assert.equal(j.sent.length, 0)
  assert.equal(rows.length, 0)
})

test('with AI off, or credits that stop the job, nothing is sent', async () => {
  for (const [o, job] of [
    [{ on: false }, 'clash'],
    [{ room: 'stopped' as Room }, 'clash'],
    [{ room: 'out' as Room }, 'reply'],
    [{ room: 'busy' as Room }, 'log'],
    [{ fails: true }, 'clash']
  ] as const) {
    const { ledger: l, rows } = ledger(o)
    const j = typesafe(200, answered)
    assert.equal(await jev({ ...request, job }, l, j.fetcher, 'key'), null)
    assert.equal(j.sent.length, 0)
    assert.equal(rows.length, 0)
  }
})

test('record keeping goes on past the month’s credits, like Claude’s', async () => {
  const { ledger: l } = ledger({ room: 'out' })
  const j = typesafe(200, answered)
  const out = await jev(request, l, j.fetcher, 'key')
  assert.deepEqual(out?.answers, answered.answers)
})

test('a request sends the pinned model, the state and the questions, with the key', async () => {
  const { ledger: l } = ledger()
  const j = typesafe(200, answered)
  await jev(request, l, j.fetcher, 'secret-key')
  assert.equal(j.sent.length, 1)
  assert.equal(j.sent[0].url, 'https://api.typesafe.ai/v1/systemone')
  const headers = j.sent[0].init.headers as Record<string, string>
  assert.equal(headers.Authorization, 'Bearer secret-key')
  assert.deepEqual(JSON.parse(String(j.sent[0].init.body)), {
    model: 'jev-1.14.0',
    state: request.state,
    questions: request.questions
  })
})

test('an answer is logged at Jev’s price: what it read, and nothing for what it answered', async () => {
  const { ledger: l, rows } = ledger()
  const out = await jev(request, l, typesafe(200, answered).fetcher, 'key')
  assert.equal(out?.usageId, 'usage-1')
  assert.deepEqual(rows, [
    {
      model: 'jev-1.14.0',
      input: 2581,
      cacheWrite: 0,
      cacheRead: 0,
      output: 0,
      requests: 1,
      // 2,581 tokens at $0.042 a million.
      costUsd: 0.000108,
      job: 'clash',
      promptVersion: 'jev-clash-3',
      outcome: 'end',
      run: 'run-1'
    }
  ])
})

test('a failed request answers null and is logged as failed', async () => {
  for (const [status, body] of [
    [500, { error: 'busy' }],
    [401, { error: 'bad key' }],
    // An answer missing for one of the questions is no answer at all.
    [200, { answers: {}, usage: { input_tokens: 40 } }],
    [200, 'not json']
  ] as const) {
    const { ledger: l, rows } = ledger()
    assert.equal(await jev(request, l, typesafe(status, body).fetcher, 'key'), null)
    assert.equal(rows.length, 1)
    assert.equal(rows[0].outcome, 'failed')
  }
})

test('Jev out of reach, or too slow, answers null and never throws', async () => {
  const { ledger: l, rows } = ledger()
  const out = await jev(
    request,
    l,
    async () => {
      throw new DOMException('The operation timed out.', 'TimeoutError')
    },
    'key'
  )
  assert.equal(out, null)
  assert.deepEqual(
    rows.map((r) => [r.outcome, r.costUsd]),
    [['failed', 0]]
  )
})

test('answers are read safely: chances stay between 0 and 1, and an odd answer is no', () => {
  assert.equal(yesOf({ type: 'noul', noul: 0.8 }), 0.8)
  assert.equal(yesOf({ type: 'noul', noul: 1.4 }), 1)
  assert.equal(yesOf({ type: 'noul', noul: Number.NaN }), 0)
  assert.equal(yesOf(undefined), 0)
  assert.equal(yesOf({ type: 'choice', choice: 'yes', confidence: 1 }), 0)
  assert.deepEqual(pickOf({ type: 'choice', choice: 'decided', confidence: 0.9 }), {
    choice: 'decided',
    sure: 0.9
  })
  assert.deepEqual(pickOf({ type: 'noul', noul: 1 }), { choice: null, sure: 0 })
  assert.deepEqual(pickOf(undefined), { choice: null, sure: 0 })
})
