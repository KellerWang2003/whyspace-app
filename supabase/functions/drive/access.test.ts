import assert from 'node:assert/strict'
import { test } from 'node:test'
import { fromCapabilities, fromPermissions } from './access.ts'

test("Google's own answer for someone's sign-in", () => {
  assert.equal(fromCapabilities({ canEdit: true, canComment: true }), 'edit')
  assert.equal(fromCapabilities({ canEdit: false, canComment: true }), 'comment')
  assert.equal(fromCapabilities({ canEdit: false }), 'view')
  assert.equal(fromCapabilities(undefined), 'view')
})

test('read from who a file is shared with: the most any of their addresses lets them do', () => {
  const shared = [
    { type: 'user', role: 'owner', emailAddress: 'ana@gmail.example' },
    { type: 'user', role: 'reader', emailAddress: 'Ben@Work.example' },
    { type: 'domain', role: 'commenter', domain: 'work.example' }
  ]
  assert.equal(fromPermissions(shared, ['ana@gmail.example']), 'edit')
  assert.equal(fromPermissions(shared, ['ben@work.example', null]), 'comment')
  assert.equal(fromPermissions(shared, ['cy@else.example']), 'none')
  assert.equal(fromPermissions([{ type: 'anyone', role: 'reader' }], ['cy@else.example']), 'view')
  assert.equal(
    fromPermissions(
      [{ type: 'user', role: 'writer', emailAddress: 'cy@else.example', deleted: true }],
      ['cy@else.example']
    ),
    'none'
  )
})

test("shared with a group they might be in, it can't be sure", () => {
  const shared = [{ type: 'group', role: 'writer', emailAddress: 'team@work.example' }]
  assert.equal(fromPermissions(shared, ['cy@else.example']), null)
  assert.equal(
    fromPermissions([...shared, { type: 'anyone', role: 'reader' }], ['cy@else.example']),
    'view'
  )
})
