import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  DOC,
  FOLDER,
  KEEP,
  SHEET,
  SHORTCUT,
  SLIDES,
  isFileId,
  kept,
  linkOf,
  rowsOf,
  sheetRange,
  sheetsText,
  typeOf
} from './text.ts'

test("a file's type says how it's drawn, read and changed", () => {
  assert.deepEqual(typeOf(DOC), {
    kind: 'doc',
    source: 'Google Docs',
    read: 'markdown',
    edit: 'docs'
  })
  assert.deepEqual(typeOf(SHEET), {
    kind: 'sheet',
    source: 'Google Sheets',
    read: 'sheets',
    edit: 'sheets'
  })
  assert.deepEqual(typeOf(SLIDES), {
    kind: 'doc',
    source: 'Google Slides',
    read: 'plain',
    edit: 'slides'
  })
  assert.deepEqual(typeOf('application/pdf'), {
    kind: 'doc',
    source: 'Google Drive',
    read: null,
    edit: null
  })
  assert.deepEqual(typeOf('text/markdown'), {
    kind: 'doc',
    source: 'Google Drive',
    read: 'download',
    edit: null
  })
  assert.equal(typeOf('video/mp4')?.kind, 'video')
  assert.equal(typeOf(FOLDER), null)
  assert.equal(typeOf(SHORTCUT), null)
})

test("Google's link is kept, and one is made when it gives none", () => {
  assert.equal(
    linkOf('abc', DOC, 'https://docs.google.com/document/d/abc/edit?usp=drivesdk'),
    'https://docs.google.com/document/d/abc/edit?usp=drivesdk'
  )
  assert.equal(
    linkOf('abc', DOC, 'https://evil.example/x'),
    'https://docs.google.com/document/d/abc/edit'
  )
  assert.equal(linkOf('abc', 'application/pdf'), 'https://drive.google.com/file/d/abc/view')
})

test("Drive's ids are letters, digits, - and _", () => {
  assert.ok(isFileId('1AbC-d_9'))
  assert.ok(!isFileId('../x'))
  assert.ok(!isFileId(''))
  assert.ok(!isFileId('a'.repeat(201)))
})

test('words are kept tidy, and a long copy stops at a line and says so', () => {
  assert.deepEqual(kept('﻿Hi  \r\nthere\n\n\n\n\nend'), { text: 'Hi\nthere\n\n\nend', cut: false })
  const long = Array.from({ length: 3000 }, (_, i) => `Line ${i} ${'x'.repeat(40)}`).join('\n')
  const k = kept(long)
  assert.ok(k.cut)
  assert.ok(k.text.length <= KEEP)
  assert.ok(k.text.endsWith('x'))
})

test('a spreadsheet reads as a table for each sheet with rows', () => {
  const text = sheetsText([
    { title: 'Answers', rows: [['Name', 'Vet', ''], ['Mia', 'Yes | maybe'], [], []] },
    { title: 'Empty', rows: [] }
  ])
  assert.equal(text, '## Answers\n\n| Name | Vet |\n| --- | --- |\n| Mia | Yes \\| maybe |')
})

test("a sheet's name is quoted for a range, and suggested rows stay words", () => {
  assert.equal(sheetRange("Owner's answers"), "'Owner''s answers'!A1")
  assert.deepEqual(rowsOf([['Mia', '=IMPORTXML("x")', 3]]), [['Mia', '=IMPORTXML("x")', '3']])
  assert.equal(rowsOf([]), null)
  assert.equal(rowsOf([['a'], 'b']), null)
})
