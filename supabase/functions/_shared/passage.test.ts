import assert from 'node:assert/strict'
import { test } from 'node:test'
import { folded, plainLines, timesInCopy, wordsOf } from './passage.ts'

test('Markdown reads as its words', () => {
  assert.equal(wordsOf('# What owners told us'), 'What owners told us')
  assert.equal(
    wordsOf('- **Most** want _one_ number, not a [chart](https://x.example).'),
    'Most want one number, not a chart.'
  )
  assert.equal(wordsOf('1\\. Check the app at night'), '1. Check the app at night')
  assert.equal(wordsOf('| Name | Vet |\n| --- | --- |\n| Mia | Yes |'), 'Name Vet Mia Yes')
  assert.equal(wordsOf('snake_case stays, _this_ goes'), 'snake_case stays, this goes')
})

test('quotes, dashes and spaces of any kind compare as their plain kind', () => {
  assert.equal(folded('“Vet” sharing — soon  now').text, '"Vet" sharing - soon now')
  assert.equal(
    timesInCopy('Owners said “share it with the vet.”', 'Owners said "share it with the vet."'),
    1
  )
})

test('folded text knows where each character came from', () => {
  const f = folded('  a \n\n b ')
  assert.equal(f.text, 'a b')
  assert.deepEqual(f.from, [2, 3, 7])
})

test('a passage is counted wherever its words are, across lines and marks', () => {
  const copy =
    '# What owners told us\n\nMost want one number,\nnot a chart. Two asked for **vet** sharing.\n\nMost want one number.'
  assert.equal(timesInCopy(copy, 'Most want one number, not a chart.'), 1)
  assert.equal(timesInCopy(copy, 'Two asked for vet sharing'), 1)
  assert.equal(timesInCopy(copy, 'Most want one number'), 2)
  assert.equal(timesInCopy(copy, 'Nobody said this'), 0)
  assert.equal(timesInCopy(copy, '   '), 0)
})

test("Bobbin's words lose their marks but keep their lines", () => {
  assert.equal(
    plainLines('- **Two** owners asked.\n- Both would pay.\n\n\n\n'),
    'Two owners asked.\nBoth would pay.'
  )
  assert.equal(
    plainLines('## A heading\nSee [the study](https://x.example).'),
    'A heading\nSee the study.'
  )
})
