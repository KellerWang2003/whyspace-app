// Checks for Latest updates' summary job, without Claude or a database. Run them with Node:
//   node --test "supabase/functions/duet/updates/*.test.ts"
// They check what Claude is given and how its words are kept. Whether the sentences read well is
// for real answers on a signed-in Home.

import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  cleanSummary,
  isQuiet,
  linesOf,
  readChanges,
  type Changes,
  type DecisionEdit
} from './changes.ts'

const ME = 'me'

function changes(over: Partial<Changes> = {}): Changes {
  return {
    decisions: [],
    edits: [],
    older: new Map(),
    clashes: [],
    knots: [],
    artifacts: [],
    versions: [],
    threads: new Map([['t-marketing', 'Marketing']]),
    people: new Map([
      ['trevor', 'Trevor Lee'],
      ['kelly', 'Kelly']
    ]),
    total: 0,
    ...over
  }
}

const decision = (over: Partial<Changes['decisions'][number]>): Changes['decisions'][number] => ({
  id: 'd1',
  title: 'Make the promo video 15 seconds',
  why: null,
  state: 'confirmed',
  author_id: ME,
  created_at: '2026-11-22T15:00:00.000Z',
  logged_by_tool: null,
  thread_id: 't-marketing',
  replaces_id: null,
  ...over
})

// An older decision someone changed since.
const edit = (
  over: Partial<DecisionEdit['version']>,
  before?: DecisionEdit['before']
): DecisionEdit => ({
  decision: decision({ created_at: '2026-11-10T10:00:00.000Z' }),
  version: {
    decision_id: 'd1',
    number: 2,
    kind: 'edited' as const,
    title: 'Make the promo video 10 seconds',
    why: null,
    restored_from: null,
    saved_by: 'kelly',
    tool: null,
    saved_at: '2026-11-21T09:00:00.000Z',
    ...over
  },
  before
})

test('nothing changed is quiet, so Claude is never asked', () => {
  assert.equal(isQuiet(changes()), true)
  assert.equal(isQuiet(changes({ decisions: [decision({})] })), false)
  assert.equal(isQuiet(changes({ edits: [edit({})] })), false)
})

test('the person reading is "you", teammates go by their first names', () => {
  const lines = linesOf(
    changes({
      decisions: [
        decision({ why: 'Cats lose interest fast', logged_by_tool: 'Claude' }),
        decision({
          id: 'd2',
          title: 'Launch in Austin first',
          author_id: 'trevor',
          created_at: '2026-11-20T10:00:00.000Z',
          thread_id: null
        }),
        decision({
          id: 'd3',
          title: 'Where do the posters go up?',
          state: 'open',
          author_id: 'kelly',
          created_at: '2026-11-21T10:00:00.000Z'
        })
      ]
    }),
    ME
  )
  assert.deepEqual(lines, [
    '- Trevor decided “Launch in Austin first”.',
    '- Kelly asked an open question in the thread Marketing: “Where do the posters go up?” Nobody has decided it yet.',
    '- You decided “Make the promo video 15 seconds” in the thread Marketing, logged with Claude. Why: Cats lose interest fast.'
  ])
})

test('an older decision someone changed since says who changed it and what it says now', () => {
  const before = { title: 'Make the promo video 15 seconds', why: 'Cats lose interest fast.' }
  assert.deepEqual(
    linesOf(
      changes({ edits: [edit({ tool: 'Claude', why: 'Cats lose interest fast.' }, before)] }),
      ME
    ),
    [
      '- Kelly edited your decision with Claude in the thread Marketing. It now says “Make the promo video 10 seconds”. Before, it said “Make the promo video 15 seconds”.'
    ]
  )
  assert.deepEqual(
    linesOf(
      changes({
        edits: [
          edit(
            {
              kind: 'decided',
              saved_by: ME,
              title: 'Put them up at the vet',
              why: 'Cat people go there'
            },
            { title: 'Where do the posters go up?', why: null }
          )
        ]
      }),
      ME
    ),
    [
      '- You decided your open question “Where do the posters go up?” in the thread Marketing: “Put them up at the vet”. Why: Cat people go there.'
    ]
  )
  assert.deepEqual(
    linesOf(
      changes({
        edits: [
          edit(
            {
              kind: 'restored',
              number: 3,
              restored_from: 1,
              saved_by: 'trevor',
              title: before.title
            },
            { title: 'Make the promo video 10 seconds', why: null }
          )
        ]
      }),
      ME
    ),
    [
      '- Trevor brought back an earlier version of your decision in the thread Marketing: “Make the promo video 15 seconds”.'
    ]
  )
})

type Row = Record<string, unknown>
interface Query extends PromiseLike<{ data: Row[]; error: null }> {
  select(columns?: string): Query
  eq(key: string, value: unknown): Query
  is(key: string, value: null): Query
  gt(key: string, value: string | number): Query
  in(key: string, values: unknown[]): Query
  order(key: string, how: { ascending: boolean }): Query
  limit(n: number): Query
}

// A stand-in for the database: each table's rows, filtered the way the job asks for them.
function query(rows: Row[]): Query {
  const keep = (test: (r: Row) => boolean): Query => query(rows.filter(test))
  return {
    select: () => query(rows),
    eq: (k, v) => keep((r) => r[k] === v),
    is: (k, v) => keep((r) => (r[k] ?? null) === v),
    gt: (k, v) => keep((r) => (typeof v === 'number' ? Number(r[k]) > v : String(r[k]) > v)),
    in: (k, vs) => keep((r) => vs.includes(r[k])),
    order: (k, how) =>
      query(
        [...rows].sort(
          (a, b) => String(a[k]).localeCompare(String(b[k])) * (how.ascending ? 1 : -1)
        )
      ),
    limit: (n) => query(rows.slice(0, n)),
    then: (done, failed) => Promise.resolve({ data: rows, error: null }).then(done, failed)
  }
}
const fakeDb = (tables: Record<string, Row[]>): Parameters<typeof readChanges>[0] =>
  ({ from: (table: string) => query(tables[table] ?? []) }) as unknown as Parameters<
    typeof readChanges
  >[0]

test('a decision added since that a teammate changed after is their edit, with what it said before', async () => {
  const at = (day: number, hour = 9): string =>
    `2026-11-${day}T${String(hour).padStart(2, '0')}:00:00.000Z`
  const row = (over: Row): Row => ({
    project_id: 'p',
    state: 'confirmed',
    logged_by_tool: null,
    thread_id: 't-marketing',
    replaces_id: null,
    withdrawn_at: null,
    ...over
  })
  const version = (over: Row): Row => ({
    project_id: 'p',
    kind: 'edited',
    why: null,
    restored_from: null,
    tool: null,
    ...over
  })
  const db = fakeDb({
    threads: [{ id: 't-marketing', name: 'Marketing', project_id: 'p' }],
    decisions: [
      // Yours, logged with Claude since, then Trevor changed it.
      row({
        id: 'd1',
        title: 'Make the promo video 12 seconds',
        why: 'Cats lose interest fast, and 12 seconds still tells the story.',
        author_id: ME,
        created_at: at(22),
        logged_by_tool: 'Claude'
      }),
      // Trevor's, since, and only Trevor changed it after.
      row({
        id: 'd2',
        title: 'Make the posters blue, like the brand',
        why: 'Blue matches the logo.',
        author_id: 'trevor',
        created_at: at(23)
      })
    ],
    decision_versions: [
      version({
        decision_id: 'd1',
        number: 1,
        kind: 'logged',
        title: 'Make the promo video 15 seconds',
        why: 'Cats lose interest fast.',
        saved_by: ME,
        tool: 'Claude',
        saved_at: at(22)
      }),
      version({
        decision_id: 'd1',
        number: 2,
        title: 'Make the promo video 12 seconds',
        why: 'Cats lose interest fast, and 12 seconds still tells the story.',
        saved_by: 'trevor',
        saved_at: at(24)
      }),
      version({
        decision_id: 'd2',
        number: 1,
        kind: 'logged',
        title: 'Make the posters blue',
        saved_by: 'trevor',
        saved_at: at(23)
      }),
      version({
        decision_id: 'd2',
        number: 2,
        title: 'Make the posters blue, like the brand',
        why: 'Blue matches the logo.',
        saved_by: 'trevor',
        saved_at: at(23, 10)
      })
    ],
    profiles: [{ id: 'trevor', name: 'Trevor Lee' }]
  })
  const c = await readChanges(db, 'p', at(21), ME)
  assert.deepEqual(
    c.decisions.map((d) => d.id),
    ['d2']
  )
  assert.deepEqual(linesOf(c, ME), [
    '- Trevor decided “Make the posters blue, like the brand” in the thread Marketing. Why: Blue matches the logo.',
    '- Trevor edited your decision in the thread Marketing. It now says “Make the promo video 12 seconds”. Before, it said “Make the promo video 15 seconds”. Why: Cats lose interest fast, and 12 seconds still tells the story.'
  ])
})

test('a clash names both decisions and Whyspace’s reason', () => {
  const red = decision({ id: 'red', title: 'Make the end card red' })
  const lines = linesOf(
    changes({
      decisions: [red],
      older: new Map([
        [
          'blue',
          {
            id: 'blue',
            title: 'Change the brand color from red to blue',
            state: 'confirmed',
            author_id: 'trevor'
          }
        ]
      ]),
      clashes: [
        {
          decision_id: 'red',
          clashes_with_id: 'blue',
          note: "The brand changed to blue because cats can't see red",
          created_at: '2026-11-22T15:00:01.000Z'
        }
      ]
    }),
    ME
  )
  assert.equal(lines[0], '- You decided “Make the end card red” in the thread Marketing.')
  assert.equal(
    lines[1],
    "- Clash: your decision “Make the end card red” goes against Trevor’s decision “Change the brand color from red to blue”. Whyspace says why: The brand changed to blue because cats can't see red."
  )
})

test('a doc kept in Whyspace lists each version saved since, anything else that it was updated', () => {
  const lines = linesOf(
    changes({
      artifacts: [
        {
          id: 'plan',
          name: 'Promo video plan',
          kind: 'doc',
          source: 'Whyspace',
          owner_id: ME,
          thread_id: 't-marketing',
          updated_at: '2026-11-23T10:00:00.000Z'
        },
        {
          id: 'proto',
          name: 'Whiskr prototype',
          kind: 'prototype',
          source: 'Link',
          owner_id: 'kelly',
          thread_id: null,
          updated_at: '2026-11-21T10:00:00.000Z'
        }
      ],
      versions: [
        {
          artifact_id: 'plan',
          number: 3,
          note: 'Added the end card',
          saved_by: 'kelly',
          tool: 'ChatGPT',
          created_at: '2026-11-23T10:00:00.000Z'
        }
      ]
    }),
    ME
  )
  assert.deepEqual(lines, [
    '- Kelly’s prototype “Whiskr prototype” was updated.',
    '- Kelly saved version 3 of the doc “Promo video plan” with ChatGPT in the thread Marketing. What changed: Added the end card.'
  ])
})

test('what Claude wrote is kept as plain sentences, and a cut one is dropped', () => {
  assert.equal(
    cleanSummary('  **You** planned the\npromo video.  '),
    'You planned the promo video.'
  )
  assert.equal(cleanSummary('“Kelly updated the prototype.”'), 'Kelly updated the prototype.')
  assert.equal(cleanSummary('You planned the promo video and'), '')
  assert.equal(cleanSummary(''), '')
  const long = `${'Kelly updated the prototype and the app design. '.repeat(8)}`
  const kept = cleanSummary(long)
  assert.ok(kept.length <= 320 && kept.endsWith('.'))
})
