import assert from 'node:assert/strict'
import { test } from 'node:test'
import { type Doc, type Structural, editsFor, find, paragraphsOf } from './docs-edit.ts'

// A small document the way Docs describes it: a title, a heading, two bullet points, a table and an
// empty last line. Each paragraph ends in its own newline, and indexes count from 1.
function doc(): Doc {
  let at = 1
  const para = (text: string, style = 'NORMAL_TEXT'): Structural => {
    const start = at
    at += text.length
    return {
      startIndex: start,
      endIndex: at,
      paragraph: {
        elements: [{ startIndex: start, endIndex: at, textRun: { content: text } }],
        paragraphStyle: { namedStyleType: style }
      }
    }
  }
  const content = [
    para('Interview notes\n', 'TITLE'),
    para('What owners told us\n', 'HEADING_1'),
    para('Most want one number, not a chart.\n'),
    para('Two asked for sharing with a vet.\n')
  ]
  const tableStart = at
  at += 1
  const cell = para('Mia said “yes”\n')
  at += 1
  content.push({
    startIndex: tableStart,
    endIndex: at,
    table: { tableRows: [{ tableCells: [{ content: [cell] }] }] }
  } as never)
  content.push(para('\n'))
  return { revisionId: 'rev-7', body: { content } }
}

test('every paragraph, the ones in tables too', () => {
  const ps = paragraphsOf(doc())
  assert.deepEqual(
    ps.map((p) => p.style),
    ['TITLE', 'HEADING_1', 'NORMAL_TEXT', 'NORMAL_TEXT', 'NORMAL_TEXT', 'NORMAL_TEXT']
  )
  assert.equal(ps[4].text, 'Mia said “yes”\n')
})

test('a passage is found by its words, wherever its marks and spaces were', () => {
  const d = doc()
  assert.deepEqual(find(d, 'Most want **one** number, not a chart.'), { start: 37, end: 71 })
  assert.deepEqual(find(d, 'not a chart. Two asked'), { start: 59, end: 81 })
  assert.deepEqual(find(d, 'Mia said "yes"'), { start: 107, end: 121 })
  assert.equal(find(d, 'Nobody said this'), 'missing')
  assert.equal(find(d, 'a'), 'many')
})

test('added after a passage: a new paragraph after its own, with no bold from before, under the revision read', () => {
  const edits = editsFor(doc(), {
    how: 'add_after',
    passage: 'Most want one number',
    body: '- **Two** owners would pay.'
  })
  assert.deepEqual(edits, {
    requests: [
      { insertText: { location: { index: 71 }, text: '\nTwo owners would pay.' } },
      {
        updateTextStyle: {
          range: { startIndex: 72, endIndex: 93 },
          textStyle: {},
          fields: 'bold,italic,underline,strikethrough,link'
        }
      }
    ],
    writeControl: { requiredRevisionId: 'rev-7' }
  })
})

test('added after a heading, the new words are body text', () => {
  const edits = editsFor(doc(), {
    how: 'add_after',
    passage: 'What owners told us',
    body: 'Eight owners so far.'
  })
  assert.ok(typeof edits === 'object')
  assert.deepEqual(edits.requests[2], {
    updateParagraphStyle: {
      range: { startIndex: 37, endIndex: 57 },
      paragraphStyle: { namedStyleType: 'NORMAL_TEXT' },
      fields: 'namedStyleType'
    }
  })
})

test('a replaced passage goes and the new words take its place', () => {
  const edits = editsFor(doc(), { how: 'replace', passage: 'not a chart', body: 'not a graph' })
  assert.ok(typeof edits === 'object')
  assert.deepEqual(edits.requests, [
    { deleteContentRange: { range: { startIndex: 59, endIndex: 70 } } },
    { insertText: { location: { index: 59 }, text: 'not a graph' } }
  ])
})

test('added at the end fills an empty last line instead of leaving it above', () => {
  const edits = editsFor(doc(), { how: 'add_at_end', body: 'Next: ask vets.' })
  assert.ok(typeof edits === 'object')
  assert.deepEqual(edits.requests[0], {
    insertText: { location: { index: 123 }, text: 'Next: ask vets.' }
  })
})

test("no change when the words moved, are there twice, or Docs can't take it", () => {
  assert.equal(editsFor(doc(), { how: 'add_after', passage: 'Gone now', body: 'x' }), 'missing')
  assert.equal(editsFor(doc(), { how: 'replace', passage: 'a', body: 'x' }), 'many')
  assert.equal(editsFor(doc(), { how: 'add_rows', body: 'x' }), 'cant')
  assert.equal(editsFor(doc(), { how: 'add_after', passage: 'Most want', body: '  ' }), 'cant')
})
