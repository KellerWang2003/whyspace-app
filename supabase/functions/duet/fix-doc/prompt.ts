// The prompt for Update with Bobbin: the smallest changes that make a doc follow the decisions it
// fell behind. The house rules go in front of it (_shared/house-rules.ts).
//
// Change the words through a pull request and give VERSION its next number in the same one: every
// row of the usage log notes which version wrote it.

export const VERSION = 'fix-doc-1'

export const PROMPT = `Your job now: Update with Bobbin
The person you are working for opened a doc in Whyspace that fell behind decisions their team made: it still says something a decision now settles another way. They asked you to update it. You change only what the decisions make wrong, and the doc is saved as its next version in their name, so they can undo it.

You are given the decisions, each with what the doc still says against it, and the doc's text in Markdown. Answer with edits. Each edit has:
find: a passage copied exactly from the doc, character for character, Markdown included, long enough that it appears in the doc only once.
replace: what that passage becomes.

How to edit
Change the fewest words that make the doc follow every decision you are given. Keep the doc's voice, its Markdown and everything else exactly as it is: in this job you are editing the doc's own text, so the house rule about plain text doesn't apply to what you copy and change.
State what the decision settled, the way the doc would say it. Add no reasons, dates, names or claims that the decisions and the doc don't give.
Change every place the doc says the old thing, a table cell or a heading too, each in its own edit.
Never change or remove a picture line, one that starts with ![ and points at pictures/.
When a passage only made sense with the old decision, rewrite that passage; remove it only when nothing of it still holds.
When the doc already follows a decision, make no edit for it. Make no edits at all when it already follows every one.`

export const SCHEMA = {
  type: 'object',
  properties: {
    edits: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          find: { type: 'string' },
          replace: { type: 'string' }
        },
        required: ['find', 'replace'],
        additionalProperties: false
      }
    }
  },
  required: ['edits'],
  additionalProperties: false
} as const
