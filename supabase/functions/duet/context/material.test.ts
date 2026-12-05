// Checks for the context doc job, without Claude or a database. Run them with Node:
//   node --test "supabase/functions/duet/context/*.test.ts"
// They check when a doc is due, what Claude is given and how its words are kept. Whether a doc
// reads well is for the testing page (#/test), with real answers.

import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  changesOf,
  cleanDoc,
  isDue,
  latest,
  noteOf,
  promptOf,
  timeOf,
  type DecisionRow,
  type DocNow,
  type KnotRow,
  type Material
} from './material.ts'

const COVERS = '2026-11-20T12:00:00.000000+00:00'

function material(over: Partial<Material> = {}): Material {
  return {
    kind: 'thread',
    project: { id: 'p', name: 'Whiskr', brief: null, workspace_id: 'w' },
    thread: { id: 't', name: 'Marketing', intent: 'Get cat owners to try Whiskr.' },
    doc: null,
    decisions: [],
    archived: [],
    artifacts: [],
    builtFrom: [],
    sources: [],
    versions: [],
    knots: [],
    threads: [],
    people: new Map([
      ['trevor', 'Trevor Lee'],
      ['kelly', 'Kelly'],
      ['maya', 'Maya Chen']
    ]),
    newest: null,
    ...over
  }
}

const doc = (over: Partial<DocNow> = {}): DocNow => ({
  id: 'doc',
  number: 3,
  body: 'A 15-second promo for the launch.\n\nTrevor is cutting it.',
  by_whyspace: true,
  written_by: 'kelly',
  written_at: COVERS,
  covers_at: COVERS,
  ...over
})

const decision = (over: Partial<DecisionRow> = {}): DecisionRow => ({
  id: 'd1',
  title: 'Make the promo video 10 seconds',
  why: 'Cats lose interest fast.',
  state: 'confirmed',
  author_id: 'maya',
  logged_by_tool: null,
  thread_id: 't',
  replaces_id: null,
  created_at: '2026-11-21T09:00:00.000Z',
  updated_at: '2026-11-21T09:00:00.000Z',
  withdrawn_at: null,
  ...over
})

const knot = (over: Partial<KnotRow> = {}): KnotRow => ({
  id: 'k1',
  title: 'Record the voice-over',
  state: 'open',
  assignee_id: 'trevor',
  created_by: 'kelly',
  due_on: '2026-12-02',
  tied_at: null,
  thread_id: 't',
  created_at: '2026-11-10T09:00:00.000Z',
  updated_at: '2026-11-10T09:00:00.000Z',
  ...over
})

test('times written in different ways compare by the moment they name', () => {
  assert.ok(timeOf('2026-11-20T12:00:00.001Z') > timeOf('2026-11-20T12:00:00.000000+00:00'))
  assert.equal(timeOf('-infinity'), Number.NEGATIVE_INFINITY)
  assert.equal(timeOf(null), Number.NEGATIVE_INFINITY)
  assert.equal(
    latest(['2026-11-20T12:00:00Z', '-infinity', null, '2026-11-21T08:00:00+00:00']),
    '2026-11-21T08:00:00+00:00'
  )
  assert.equal(latest([]), null)
})

test('a doc is due when something changed after what its newest version covers', () => {
  assert.equal(isDue({ doc: null, newest: null }), false, 'nothing to write about')
  assert.equal(isDue({ doc: null, newest: COVERS }), true, 'never written, with something in it')
  assert.equal(isDue({ doc: doc({ body: null, number: 0 }), newest: COVERS }), true)
  assert.equal(isDue({ doc: doc(), newest: COVERS }), false, 'covers the newest change')
  assert.equal(isDue({ doc: doc(), newest: '2026-11-20T12:00:00.500Z' }), true)
  assert.equal(isDue({ doc: doc({ covers_at: '-infinity' }), newest: COVERS }), true)
})

test('what changed lists what came after the newest version, oldest first, by first name', () => {
  const m = material({
    doc: doc(),
    decisions: [
      decision(),
      decision({
        id: 'd2',
        title: 'Which voice reads the tagline?',
        state: 'open',
        author_id: 'trevor',
        logged_by_tool: 'Claude',
        created_at: '2026-11-21T08:00:00.000Z',
        updated_at: '2026-11-21T08:00:00.000Z'
      }),
      decision({
        id: 'd3',
        title: 'Use blue for the end card',
        created_at: '2026-11-01T08:00:00.000Z',
        updated_at: '2026-11-22T08:00:00.000Z'
      }),
      decision({
        id: 'd4',
        title: 'Old enough to leave out',
        created_at: '2026-11-01T08:00:00.000Z',
        updated_at: '2026-11-02T08:00:00.000Z'
      })
    ],
    archived: [
      decision({
        id: 'd5',
        title: 'Make the end card red',
        withdrawn_at: '2026-11-22T10:00:00.000Z'
      })
    ],
    knots: [
      knot(),
      knot({
        id: 'k2',
        title: 'Export the end card',
        state: 'tied',
        assignee_id: 'kelly',
        tied_at: '2026-11-23T10:00:00.000Z',
        updated_at: '2026-11-23T10:00:00.000Z'
      })
    ]
  })
  assert.deepEqual(changesOf(m), [
    '- Trevor asked an open question with Claude: “Which voice reads the tagline?”',
    '- Maya logged a decision: “Make the promo video 10 seconds”.',
    '- The decision “Use blue for the end card” was changed.',
    '- The decision “Make the end card red” was archived, so it no longer stands.',
    '- Kelly finished the task “Export the end card”.'
  ])
  assert.equal(
    noteOf(m),
    'After 2 new decisions, 1 changed decision, 1 archived decision and 1 task changed'
  )
})

test('a first version has no changes to list and says so in History', () => {
  const m = material({ decisions: [decision()], newest: '2026-11-21T09:00:00.000Z' })
  assert.deepEqual(changesOf(m), [])
  assert.equal(noteOf(m), 'First version')
  const prompt = promptOf(m)
  assert.match(prompt, /^\[The context doc of the thread Marketing, in the project Whiskr\.\]/)
  assert.match(
    prompt,
    /What the thread is for, as the team wrote it:\nGet cat owners to try Whiskr\./
  )
  assert.doesNotMatch(prompt, /The doc as it is now/)
  assert.match(
    prompt,
    /- “Make the promo video 10 seconds”\. Decided by Maya\. Why: Cats lose interest fast\./
  )
})

test('Claude is told who wrote the doc as it is now, so a person’s words are kept', () => {
  const byPerson = promptOf(material({ doc: doc({ by_whyspace: false, written_by: 'kelly' }) }))
  assert.match(byPerson, /The doc as it is now \(version 3, Kelly wrote it\):\nA 15-second promo/)
  assert.match(byPerson, /What changed since that version: nothing that it would mention\./)
  const byWhyspace = promptOf(material({ doc: doc() }))
  assert.match(byWhyspace, /\(version 3, Whyspace wrote it\)/)
})

test('decisions say how settled they are, knots who has them', () => {
  const prompt = promptOf(
    material({
      decisions: [
        decision({ state: 'open', title: 'Which voice?', why: null, author_id: 'trevor' }),
        // A guess from before every logged decision was decided reads as decided.
        decision({ id: 'd2', state: 'inferred', title: 'Make it 15 seconds', why: null })
      ],
      knots: [
        knot({ state: 'tied', title: 'Done one', tied_at: COVERS }),
        knot({ id: 'k2', assignee_id: null, due_on: null, title: 'Nobody yet' })
      ]
    })
  )
  assert.match(
    prompt,
    /- “Which voice\?” Open question, nobody has answered it yet\. Asked by Trevor\./
  )
  assert.match(prompt, /- “Make it 15 seconds”\. Decided by Maya\./)
  // Knots still to do come before tied ones.
  assert.ok(prompt.indexOf('Nobody yet') < prompt.indexOf('Done one'))
  assert.match(prompt, /- “Nobody yet”, still to do, nobody has it yet\./)
  assert.match(prompt, /- “Done one”, done\./)
})

test('a project’s doc reads its threads’ docs, and a little about a thread with none', () => {
  const prompt = promptOf(
    material({
      kind: 'project',
      thread: null,
      project: { id: 'p', name: 'Whiskr', brief: 'A swipe app for cats.', workspace_id: 'w' },
      threads: [
        {
          id: 't1',
          name: 'Brand',
          intent: null,
          doc: { body: 'The brand is blue now.', written_at: COVERS },
          decisions: [],
          knotsOpen: 0
        },
        {
          id: 't2',
          name: 'App',
          intent: 'The swipe app itself.',
          doc: null,
          decisions: [{ title: 'Add a moving dot', open: false }],
          knotsOpen: 2
        }
      ]
    })
  )
  assert.match(prompt, /^\[The context doc of the project Whiskr, at the top of its Home\.\]/)
  assert.match(prompt, /The project's brief, as the team wrote it:\nA swipe app for cats\./)
  assert.match(prompt, /The thread Brand\. Its context doc says:\nThe brand is blue now\./)
  assert.match(
    prompt,
    /The thread App, with no context doc yet\. What it's for: The swipe app itself\. Its newest decisions: “Add a moving dot”\. 2 tasks still to do\./
  )
  assert.match(prompt, /No decisions in no thread\./)
})

test('what Claude wrote is kept as plain paragraphs', () => {
  assert.equal(
    cleanDoc(
      '## Context\n\n**A 10-second promo** for the launch.\n\n- The script is on v3.\n- Trevor records the voice-over.'
    ),
    'A 10-second promo for the launch.\n\nThe script is on v3. Trevor records the voice-over.'
  )
  assert.equal(
    cleanDoc('“A promo for the launch.\n\nIt’s on v3.”'),
    'A promo for the launch.\n\nIt’s on v3.'
  )
  assert.equal(cleanDoc('A promo for the launch, and then'), '', 'stops halfway')
  assert.equal(cleanDoc('   '), '')
  const long = Array.from({ length: 60 }, (_, i) => `Sentence number ${i} is here.`).join(' ')
  const kept = cleanDoc(`${long}\n\n${long}`)
  assert.ok(kept.length <= 1800 && kept.endsWith('.'), `${kept.length}`)
  assert.equal(
    cleanDoc('One.\n\nTwo.\n\nThree.\n\nFour.\n\nFive.'),
    'One.\n\nTwo.\n\nThree.\n\nFour.'
  )
})

test('an artifact says what it was built from, and when that changed after it', () => {
  const prototype = {
    id: 'a1',
    name: 'Swipe prototype',
    kind: 'prototype',
    source: 'Figma',
    summary: null,
    version: null,
    owner_id: 'trevor',
    thread_id: 't',
    created_at: '2026-11-18T09:00:00.000Z',
    updated_at: '2026-11-19T09:00:00.000Z'
  }
  const script = {
    id: 's1',
    name: 'Promo script',
    version: 'v4',
    updated_at: '2026-11-21T10:00:00.000Z'
  }
  const brief = {
    id: 's2',
    name: 'Brand brief',
    version: null,
    updated_at: '2026-11-17T10:00:00.000Z'
  }
  const m = material({
    doc: doc(),
    artifacts: [prototype],
    sources: [script, brief],
    builtFrom: [
      {
        artifact_id: 'a1',
        source_id: 's2',
        added_by: 'kelly',
        created_at: '2026-11-18T09:05:00.000Z'
      },
      {
        artifact_id: 'a1',
        source_id: 's1',
        added_by: 'trevor',
        created_at: '2026-11-21T11:00:00.000Z'
      }
    ],
    newest: '2026-11-21T11:00:00.000Z'
  })
  const prompt = promptOf(m)
  assert.match(
    prompt,
    /“Swipe prototype”, a prototype in Figma\. Built from “Brand brief” and “Promo script” \(v4\)\. “Promo script” changed after “Swipe prototype” was last updated\./
  )
  assert.deepEqual(changesOf(m), [
    '- “Promo script”, which “Swipe prototype” was built from, was updated.',
    '- Trevor said “Swipe prototype” was built from “Promo script”.'
  ])
  assert.equal(noteOf(m), 'After 1 updated artifact')
  assert.ok(isDue(m), 'a source that changed makes the doc due')
})
