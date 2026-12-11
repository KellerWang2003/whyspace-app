// Checks for your Bobbin's changes to Google Drive files: which changes it keeps, and what it hears
// instead. Run them with Node:
//   node --test "supabase/functions/duet/ask/*.test.ts"

import assert from 'node:assert/strict'
import { test } from 'node:test'
import { blockedBy, changeable, checkChange, editOf, keptWords, rowsOf, sheetsOf } from './drive.ts'

const DOC = 'application/vnd.google-apps.document'
const SHEET = 'application/vnd.google-apps.spreadsheet'
const SLIDES = 'application/vnd.google-apps.presentation'
const PDF = 'application/pdf'

const notes = { id: 'a1', name: 'Interview notes', mime_type: DOC, access: 'edit' as const }
const COPY = [
  '# Interview notes',
  '',
  '## What owners told us',
  '',
  'Most want **one number**, not a chart.',
  '',
  'They check it once a day, after dinner.',
  '',
  '## Next',
  '',
  'Talk to two vets. Talk to two vets.'
].join('\n')

test('only Docs, Sheets and Slides change, once read and still in Drive', () => {
  assert.equal(editOf(DOC), 'docs')
  assert.equal(editOf(SHEET), 'sheets')
  assert.equal(editOf(SLIDES), 'slides')
  assert.equal(editOf(PDF), null)
  assert.equal(changeable({ id: 'x', mime_type: DOC, has_text: true }), true)
  assert.equal(changeable({ id: 'x', mime_type: DOC, has_text: true, gone: true }), false)
  assert.equal(changeable({ id: 'x', mime_type: DOC }), false)
  assert.equal(changeable({ id: 'x', mime_type: PDF, has_text: true }), false)
})

test('what they can do in Drive blocks a change only when it is less than edit', () => {
  assert.equal(blockedBy('edit'), undefined)
  assert.equal(blockedBy(undefined), undefined)
  assert.equal(blockedBy(null), undefined)
  assert.equal(blockedBy('view'), 'view_only')
  assert.equal(blockedBy('comment'), 'view_only')
  assert.equal(blockedBy('none'), 'no_access')
})

test('a passage found once is kept, however its marks and quotes were written', () => {
  const got = checkChange(
    {
      how: 'add_after',
      passage: 'Most want one number, not a chart.',
      text: 'Two owners asked to share the number with their vet.',
      summary: '  Adds the vet finding\n under What owners told us '
    },
    notes,
    COPY
  )
  assert.ok('change' in got)
  assert.deepEqual(got.change, {
    artifact_id: 'a1',
    how: 'add_after',
    passage: 'Most want one number, not a chart.',
    body: 'Two owners asked to share the number with their vet.',
    summary: 'Adds the vet finding under What owners told us',
    blocked: undefined
  })
  // The file has a curly quote and a dash; Claude wrote them plain.
  const curly = checkChange(
    {
      how: 'replace',
      passage: "They check it once a day - they're home.",
      text: 'x',
      summary: 's'
    },
    notes,
    COPY.replace(
      'They check it once a day, after dinner.',
      'They check it once a day — they’re home.'
    )
  )
  assert.ok('change' in curly)
})

test('a passage that is missing or there twice is sent back', () => {
  const missing = checkChange(
    { how: 'add_after', passage: 'Owners love charts.', text: 'x', summary: 's' },
    notes,
    COPY
  )
  assert.ok('error' in missing && /aren't in Interview notes/.test(missing.error))
  const twice = checkChange(
    { how: 'replace', passage: 'Talk to two vets.', text: 'x', summary: 's' },
    notes,
    COPY
  )
  assert.ok('error' in twice && /2 times/.test(twice.error))
})

test('each kind of file takes its own changes', () => {
  const rowsInDoc = checkChange({ how: 'add_rows', rows: [['a']], summary: 's' }, notes, COPY)
  assert.ok('error' in rowsInDoc && /add_after, replace or add_at_end/.test(rowsInDoc.error))
  const deck = { ...notes, mime_type: SLIDES }
  const atEnd = checkChange({ how: 'add_at_end', text: 'x', summary: 's' }, deck, 'Slide words')
  assert.ok('error' in atEnd && /replace/.test(atEnd.error))
  const pdf = checkChange(
    { how: 'add_at_end', text: 'x', summary: 's' },
    { ...notes, mime_type: PDF },
    'Words'
  )
  assert.ok('error' in pdf && /can't change this kind of file/.test(pdf.error))
})

test('rows go to a sheet that is in the file, as words', () => {
  const sheet = { ...notes, name: 'Survey results', mime_type: SHEET }
  const copy =
    '## Answers\n\n| Name | Score |\n| --- | --- |\n| Ana | 4 |\n\n## Notes\n\n| A |\n| --- |'
  assert.deepEqual(sheetsOf(copy), ['Answers', 'Notes'])
  const got = checkChange(
    {
      how: 'add_rows',
      rows: [
        ['Ben', 5],
        ['Cy', '=1+1']
      ],
      sheet: 'answers',
      summary: 'Adds two rows'
    },
    sheet,
    copy
  )
  assert.ok('change' in got)
  assert.deepEqual(got.change.rows, [
    ['Ben', '5'],
    ['Cy', '=1+1']
  ])
  assert.equal(got.change.sheet, 'Answers')
  const wrong = checkChange(
    { how: 'add_rows', rows: [['x']], sheet: 'Budget', summary: 's' },
    sheet,
    copy
  )
  assert.ok('error' in wrong && /Answers, Notes/.test(wrong.error))
  assert.equal(rowsOf([]), null)
  assert.equal(rowsOf([[]]), null)
  assert.equal(rowsOf([Array.from({ length: 27 }, () => 'x')]), null)
  assert.equal(rowsOf('a,b'), null)
})

test('a file they can only view keeps the change as one that cannot be made', () => {
  const viewOnly = checkChange(
    // Where it goes doesn't matter for a change they can't make.
    { how: 'add_after', passage: 'Not in the file', text: 'x', summary: 's' },
    { ...notes, access: 'view' },
    COPY
  )
  assert.ok('change' in viewOnly)
  assert.equal(viewOnly.change.blocked, 'view_only')
  assert.match(keptWords('Survey results', viewOnly.change), /only view Survey results/)
  const none = checkChange(
    { how: 'add_at_end', text: 'x', summary: 's' },
    { ...notes, access: 'none' },
    COPY
  )
  assert.ok('change' in none && none.change.blocked === 'no_access')
  assert.match(keptWords('Survey results', none.change), /can't open Survey results/)
})

test('a deleted file, an unread one, or a change with no words is sent back', () => {
  const gone = checkChange(
    { how: 'add_at_end', text: 'x', summary: 's' },
    { ...notes, gone: true },
    COPY
  )
  assert.ok('error' in gone && /deleted in Drive/.test(gone.error))
  const unread = checkChange({ how: 'add_at_end', text: 'x', summary: 's' }, notes, '  ')
  assert.ok('error' in unread && /hasn't read/.test(unread.error))
  const noText = checkChange({ how: 'add_at_end', text: ' ', summary: 's' }, notes, COPY)
  assert.ok('error' in noText && /new words/.test(noText.error))
  const noSummary = checkChange({ how: 'add_at_end', text: 'x' }, notes, COPY)
  assert.ok('error' in noSummary && /summary/.test(noSummary.error))
  const noPassage = checkChange({ how: 'replace', text: 'x', summary: 's' }, notes, COPY)
  assert.ok('error' in noPassage && /take the place of/.test(noPassage.error))
})
