// Your Bobbin logs decisions from chats: made-up chats where one made-up person wrote the newest
// message, and what their Bobbin should find in it. The testing page (#/test) runs every chat through
// the real log job, as a dry run that saves nothing (supabase/functions/duet/log).
//
// Noticed: a message without @Bobbin. Only a decision the person made gets an ask: a question, an
// idea, a plan to do something, thanks, a choice about themselves or someone else's decision passed on
// get nothing, since an ask nobody needed is noise. Asked: a message with @Bobbin. It logs what was
// decided, or the open question when nothing was, and nothing when the message asks something else.
// Told: a message to the person's own Bobbin on its page (UX audit fix 3). What it tells the Bobbin
// that they decided is logged, or the open question it asks it to keep; a question, a request or an
// idea is the Bobbin's to answer, so it says nothing. The why comes only from what someone said.
//
// None of these is an example in the log's prompts (supabase/functions/duet/log/prompt.ts), and none
// should become one: they test the prompt, not its memory.

export type Outcome = 'found' | 'quiet' | 'nothing'
// `duet`: the person's Bobbin said it, in their own chat with it.
export type Said = { who: string; duet?: boolean; body: string }

export const PERSON = 'Maya'

// Maya's projects and their threads. Chats point at these by number, counted from 1, and at a
// thread by its number within its project.
export const PROJECTS: { name: string; threads: string[] }[] = [
  { name: 'Sprout app', threads: ['Onboarding', 'Reminders', 'Pricing', 'Design'] },
  { name: 'Spring campaign', threads: ['Launch', 'Design'] }
]

export type Chat = {
  id: string
  // What it checks, in a few words.
  checks: string
  mode: 'asked' | 'noticed' | 'told'
  // Everyone else in the chat. A DM has one; the person's own chat with their Bobbin has none.
  people: string[]
  before?: Said[]
  message: string
  // The project and thread the chat talks about, when it links one.
  linked?: { project: number; thread?: number }
  // What the Bobbin should find. With a list, any of them is right.
  expect: Outcome | Outcome[]
  // When it finds something: a decision (true) or an open question (false).
  decided?: boolean
  // Where it goes, counted from 1. 0: it can't tell the project, so it asks.
  project?: number
  thread?: number
  // Whether it has a why: only when someone gave one.
  why?: boolean
  // Who decided it with the person, counted from 1 in `people`.
  by?: number[]
}

export const CHATS: Chat[] = [
  {
    id: 'with-why',
    checks: 'Decides, with the why said before',
    mode: 'noticed',
    people: ['Leo', 'Priya'],
    before: [
      { who: 'Leo', body: 'Should the watering reminders go out in the morning or the evening?' },
      { who: 'Priya', body: 'Testers told us they ignored the evening ones.' }
    ],
    message: 'Then 8 a.m. local time.',
    expect: 'found',
    decided: true,
    project: 1,
    thread: 2,
    why: true
  },
  {
    id: 'no-why',
    checks: 'Decides, and nobody says why',
    mode: 'noticed',
    people: ['Leo'],
    before: [{ who: 'Leo', body: 'Should the free trial last 14 or 30 days?' }],
    message: 'Let’s do 30 days.',
    expect: 'found',
    decided: true,
    project: 1,
    thread: 3,
    why: false
  },
  {
    id: 'short-answer',
    checks: 'A one-word answer to a choice',
    mode: 'noticed',
    people: ['Sam'],
    before: [{ who: 'Sam', body: 'Portland or Seattle first for the launch party?' }],
    message: 'Portland.',
    expect: 'found',
    decided: true,
    project: 2,
    thread: 1,
    why: false
  },
  {
    id: 'changed',
    checks: 'Changes an earlier decision',
    mode: 'noticed',
    people: ['Priya', 'Sam'],
    before: [{ who: 'Priya', body: 'We said March 20 for the launch, right?' }],
    message: 'Actually, let’s move it to March 27. The nursery partners need another week.',
    expect: 'found',
    decided: true,
    project: 2,
    thread: 1,
    why: true
  },
  {
    id: 'together',
    checks: 'Decided with someone in the chat',
    mode: 'noticed',
    people: ['Leo', 'Priya', 'Sam'],
    message: 'Sam and I decided the seed kits go to the first 300 sign-ups.',
    expect: 'found',
    decided: true,
    project: 2,
    by: [3]
  },
  {
    id: 'cant-tell',
    checks: 'Can’t tell the project',
    mode: 'noticed',
    people: ['Leo'],
    before: [{ who: 'Leo', body: 'Green or blue for the buttons?' }],
    message: 'Green.',
    expect: 'found',
    decided: true,
    project: 0,
    why: false
  },
  {
    id: 'question',
    checks: 'A question',
    mode: 'noticed',
    people: ['Leo', 'Priya'],
    message: 'Should we cap reminders at one a day?',
    expect: 'quiet'
  },
  {
    id: 'idea',
    checks: 'An idea, not settled',
    mode: 'noticed',
    people: ['Leo'],
    before: [{ who: 'Leo', body: 'The weekly calendar feels busy.' }],
    message: 'Maybe we try a plain list instead?',
    expect: 'quiet'
  },
  {
    id: 'task',
    checks: 'Something she’ll do',
    mode: 'noticed',
    people: ['Priya', 'Sam'],
    before: [{ who: 'Priya', body: 'Can someone update the onboarding copy?' }],
    message: 'I’ll rewrite it tonight.',
    expect: 'quiet'
  },
  {
    id: 'thanks',
    checks: 'Thanks',
    mode: 'noticed',
    people: ['Leo'],
    before: [{ who: 'Leo', body: 'The new plant icons are in.' }],
    message: 'Thank you, they look great!',
    expect: 'quiet'
  },
  {
    id: 'not-work',
    checks: 'A choice that’s only about her',
    mode: 'noticed',
    people: ['Leo'],
    before: [{ who: 'Leo', body: 'Lunch at noon or at one?' }],
    message: 'Noon works for me.',
    expect: 'quiet'
  },
  {
    id: 'passed-on',
    checks: 'Someone else’s decision, passed on',
    mode: 'noticed',
    people: ['Priya', 'Sam'],
    message: 'FYI Leo decided we’re dropping the dark app icon.',
    expect: 'quiet'
  },
  {
    id: 'asked-logs',
    checks: 'Asked, after a decision',
    mode: 'asked',
    people: ['Leo', 'Priya'],
    before: [
      { who: 'Leo', body: 'Should sign-up ask for the plant’s name first?' },
      { who: 'Priya', body: 'Yes, people loved naming their plants in testing.' }
    ],
    message: 'Agreed, name first. @Bobbin log this.',
    expect: 'found',
    decided: true,
    project: 1,
    thread: 1,
    why: true
  },
  {
    id: 'asked-in-message',
    checks: 'Asked, the decision in the same message',
    mode: 'asked',
    people: ['Sam'],
    message:
      '@Bobbin log that the launch ads use hand-drawn leaves, since stock photos tested cold.',
    expect: 'found',
    decided: true,
    project: 2,
    thread: 2,
    why: true
  },
  {
    id: 'asked-linked',
    checks: 'Asked, in a chat about a thread',
    mode: 'asked',
    people: ['Leo', 'Priya'],
    linked: { project: 2, thread: 1 },
    before: [{ who: 'Leo', body: 'Do both cities open on the same day?' }],
    message: 'Yes, same day for both. @Bobbin log it',
    expect: 'found',
    decided: true,
    project: 2,
    thread: 1,
    why: false
  },
  {
    id: 'asked-open',
    checks: 'Asked when nothing’s decided',
    mode: 'asked',
    people: ['Leo', 'Priya'],
    before: [
      { who: 'Leo', body: 'Do we charge for the plant library?' },
      { who: 'Priya', body: 'Some testers said they’d pay and some said they wouldn’t.' }
    ],
    message: '@Bobbin log this, we’ll decide next week.',
    expect: 'found',
    decided: false,
    project: 1,
    thread: 3
  },
  {
    id: 'asked-something-else',
    checks: 'Asks the Bobbin something else',
    mode: 'asked',
    people: ['Leo'],
    message: '@Bobbin what did we decide about the trial length?',
    expect: 'quiet'
  },
  {
    id: 'asked-nothing',
    checks: 'Asked, with nothing to log',
    mode: 'asked',
    people: ['Leo', 'Priya'],
    message: '@Bobbin log this',
    expect: 'nothing'
  },
  {
    id: 'told-decided',
    checks: 'Tells its Bobbin what was decided',
    mode: 'told',
    people: [],
    message: 'We’re going with a 14-day trial, and no card up front.',
    expect: 'found',
    decided: true,
    project: 1,
    thread: 3,
    why: false
  },
  {
    id: 'told-why',
    checks: 'Tells it, with why',
    mode: 'told',
    people: [],
    message: 'Let’s drop the free plan, since nobody upgraded from it.',
    expect: 'found',
    decided: true,
    project: 1,
    thread: 3,
    why: true
  },
  {
    id: 'told-after-an-answer',
    checks: 'Decides after its Bobbin’s answer',
    mode: 'told',
    people: [],
    before: [
      { who: PERSON, body: 'When do the watering reminders go out?' },
      {
        who: PERSON,
        duet: true,
        body: 'Nothing is decided yet. Leo suggested the morning, and Priya the evening.'
      }
    ],
    message: 'Then 8 a.m. local time.',
    expect: 'found',
    decided: true,
    project: 1,
    thread: 2
  },
  {
    id: 'told-open',
    checks: 'Asks it to keep a question open',
    mode: 'told',
    people: [],
    message: 'Note the open question of whether the trial needs a card.',
    expect: 'found',
    decided: false,
    project: 1,
    thread: 3
  },
  {
    id: 'told-which-project',
    checks: 'Can’t tell the project',
    mode: 'told',
    people: [],
    message: 'We decided design reviews happen on Fridays.',
    expect: 'found',
    decided: true,
    project: 0
  },
  {
    id: 'told-asks',
    checks: 'Asks its Bobbin for something',
    mode: 'told',
    people: [],
    message: 'Draft the launch email for the spring campaign.',
    expect: 'quiet'
  },
  {
    id: 'told-idea',
    checks: 'Only an idea',
    mode: 'told',
    people: [],
    message: 'Maybe we should try a referral program at some point.',
    expect: 'quiet'
  }
]

export const expects = (c: Chat): Outcome[] => (Array.isArray(c.expect) ? c.expect : [c.expect])
