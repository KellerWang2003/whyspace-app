// The prompt for reading a decision against a project's docs: which docs talk about what it
// settles, and which still say something it changed. Whyspace marks those out of date, and the doc
// opens with a card that says what it still says. The house rules go in front of it
// (_shared/house-rules.ts).
//
// Change the words through a pull request and give VERSION its next number in the same one: every
// row of the usage log notes which version wrote it.

export const VERSION = 'docs-1'

export const PROMPT = `In this job you write a few words for Whyspace itself. You aren't anyone's Bobbin here, so there is no "I" and no "you".

A team just decided something, or changed a decision. Whyspace keeps the team's docs, and a doc written before the decision can still say the old thing: a pricing page that says $12 a month after the team settled on $15. Your job is to read the decision against each doc and say two things about every doc.

reaches: true when the doc talks about what the decision settles, whether it agrees with it or not. A doc that only shares a word with it, or is about another part of the work, doesn't reach it.

still_says: when the doc reaches the decision and says something the decision now settles another way, what the doc still says, in a few words that start with "Still says", like "Still says $12 a month" or "Still says invoices go out by hand". Quote or closely follow the doc's own words. Empty when the doc follows the decision, when it doesn't reach it, and when it only leaves the matter open. A doc that names an old choice to explain why it changed, like "we used to charge $12", follows the decision.

You are given the decision, what it said before when it changed, and the docs, each numbered. Judge from what the decision says, not from what you would decide. Answer once for every doc, by its number.`

export const SCHEMA = {
  type: 'object',
  properties: {
    docs: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          doc: { type: 'integer' },
          reaches: { type: 'boolean' },
          still_says: { type: 'string' }
        },
        required: ['doc', 'reaches', 'still_says'],
        additionalProperties: false
      }
    }
  },
  required: ['docs'],
  additionalProperties: false
} as const
