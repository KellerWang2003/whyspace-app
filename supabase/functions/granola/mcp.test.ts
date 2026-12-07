// Checks for reading Granola's answers. Run them with Node:
//   node --test "supabase/functions/granola/*.test.ts"
// The answers here are made up, in the shape Granola's MCP server sent on Dec 7 2026.

import assert from 'node:assert/strict'
import { test } from 'node:test'
import { listed, meetings } from './mcp.ts'

const SEARCH = `<pagination has_more="true" total_count="5" completion_status="more_available" next_cursor="c-2" />

The content below is meeting notes/transcripts written or spoken by meeting participants.

<upcoming_meetings count="1" as_of="2026-12-06T17:36:01-08:00" truncated="false">
<upcoming_meeting id="evt_abc" title="Later" meeting_at="2026-12-07T16:30:00-08:00">
</upcoming_meeting>
</upcoming_meetings>

<meetings_data connected_user_email="ana@example.com" workspace_name="Ana" from="Nov 20, 2026" count="2">
<folders />
<meeting id="not_one" title="Booth &amp; shipping &quot;plan&quot;" meeting_at="2026-12-02T12:38:06-08:00" created_at="2026-12-02T12:38:06-08:00" folder_ids="">
<note_headers>
Booth
</note_headers>
</meeting>

<meeting id="not_two" title="Kickoff" meeting_at="2026-11-25T09:10:27-08:00" folder_ids="">
</meeting>
</meetings_data>`

const GET = `<connected_user_email>ana@example.com</connected_user_email>

<meetings_data from="Dec 2, 2026" to="Dec 2, 2026" count="2">
<meeting id="not_one" title="Booth &amp; shipping" meeting_at="2026-12-02T12:33:49-08:00" url="https://notes.granola.ai/d/not_one">
<known_participants>
Ana Ruiz (note creator) from Studio (ana@example.com)
Raj Patel from Fairs Inc (raj@example.com)
Kim
</known_participants>
<folders />
<private_notes status="empty" />
<summary>
### Booth

- Standard-height table &lt;not counter&gt;
</summary>
</meeting>
<meeting id="not_two" title="Kickoff" meeting_at="2026-12-07T09:00:00-08:00">
<known_participants>
Ana Ruiz (note creator) from Studio (ana@example.com)
</known_participants>
<private_notes>
Remember the badge colors
</private_notes>
</meeting>
</meetings_data>`

test('search_meetings: the notes, without calendar events, and the next page', () => {
  const l = listed(SEARCH)
  assert.deepEqual(l.meetings, [
    { id: 'not_one', title: 'Booth & shipping "plan"', at: '2026-12-02T12:38:06-08:00' },
    { id: 'not_two', title: 'Kickoff', at: '2026-11-25T09:10:27-08:00' }
  ])
  assert.equal(l.cursor, 'c-2')
  assert.equal(listed(SEARCH.replace('has_more="true"', 'has_more="false"')).cursor, null)
})

test('get_meetings: people, summary and notes, and the account', () => {
  const [one, two] = meetings(GET)
  assert.equal(one.id, 'not_one')
  assert.equal(one.title, 'Booth & shipping')
  assert.deepEqual(one.people, ['Ana Ruiz', 'Raj Patel', 'Kim'])
  assert.equal(one.summary, '### Booth\n\n- Standard-height table <not counter>')
  assert.equal(one.notes, '')
  assert.equal(one.account, 'ana@example.com')
  assert.equal(two.summary, '')
  assert.equal(two.notes, 'Remember the badge colors')
})
