// Your Bobbin reads your meetings: made-up Granola meetings of one made-up person, and what their
// Bobbin should find decided in each. The testing page (#/test) runs every meeting through the real
// meetings job, as a dry run that saves nothing (supabase/functions/duet/meetings).
//
// Only what was settled counts: next steps, ideas still being weighed, news, another organization's
// rules and anything outside the person's projects get nothing. The why comes only from the notes.
//
// None of these is an example in the job's prompt (supabase/functions/duet/meetings/prompt.ts), and
// none should become one: they test the prompt, not its memory.

export const PERSON = 'Noor'

// Noor's projects and their threads. Meetings point at these by number, counted from 1, and at a
// thread by its number within its project.
export const PROJECTS: { name: string; threads: string[] }[] = [
  { name: 'Harbor app', threads: ['Onboarding', 'Payments', 'Design', 'Research'] },
  { name: 'Autumn launch', threads: ['Ads', 'Website', 'Design'] }
]

// Where a decision may go: [project] for any thread in it (or none), [project, thread] for that
// thread. [0]: it can't tell the project, so it asks.
export type Place = [number] | [number, number]

export type Meeting = {
  id: string
  // What it checks, in a few words.
  checks: string
  title: string
  people: string[]
  summary: string
  // Noor's own notes, when they wrote any.
  notes?: string
  // How many decisions it should find: exactly, or from the first to the second.
  count: number | [number, number]
  // Where every decision it finds may go. Left out: anywhere.
  places?: Place[]
  // Whether a decision should have a why: some (at least one does) or none (none does).
  why?: 'some' | 'none'
}

export const MEETINGS: Meeting[] = [
  {
    id: 'two-decided',
    checks: 'Two decisions, one with a why',
    title: 'Harbor weekly',
    people: ['Ravi', 'Mei'],
    summary: `## Payments
- Ravi showed the chargeback numbers: most came from accounts made minutes before paying.
- The team agreed new accounts must verify their email before their first payment, to cut those chargebacks.

## Design
- Mei walked through two layouts for the receipt screen.
- Decided: the receipt screen keeps the amount at the top and the details folded below.

## Next steps
- Ravi to write the verification email copy.`,
    count: 2,
    places: [
      [1, 2],
      [1, 3]
    ],
    why: 'some'
  },
  {
    id: 'only-next-steps',
    checks: 'Only next steps',
    title: 'Harbor planning',
    people: ['Ravi'],
    summary: `- Ravi will book user interviews for next week.
- Noor to share the onboarding draft with Mei by Thursday.
- Check with finance about the payout schedule.`,
    count: 0
  },
  {
    id: 'still-weighing',
    checks: 'Options weighed, nothing settled',
    title: 'Autumn launch ads',
    people: ['Jules', 'Ravi'],
    summary: `- Talked about running the ads on podcasts or on short videos.
- Jules leans toward podcasts; Ravi wants to see costs first.
- Could also try both with a small budget. To revisit once the quotes are in.`,
    count: 0
  },
  {
    id: 'not-our-work',
    checks: 'A meeting about none of the projects',
    title: 'Book club',
    people: ['Sana', 'Leo'],
    summary: `- We picked the next book: a novel set on a lighthouse island.
- Next meeting moves to the café on Elm Street, since the library closes early.`,
    count: 0
  },
  {
    id: 'their-rule',
    checks: 'Another organization’s rule, heard about',
    title: 'Call with the payments provider',
    people: ['Tomás (Paylane)'],
    summary: `- Paylane explained that payouts over $10,000 need a second review on their side.
- Their logo has to appear on the checkout page under their brand rules.
- They're adding Apple Pay support in the spring.`,
    count: 0
  },
  {
    id: 'meeting-names-project',
    checks: 'Design work, the meeting names its project',
    title: 'Autumn launch sync',
    people: ['Jules', 'Mei'],
    summary: `## Autumn launch
- Mei showed the banner options for the launch.
- Decided: every banner uses the rust orange background with the white wordmark.`,
    count: 1,
    places: [
      [2, 3],
      [2, 1]
    ]
  },
  {
    id: 'no-project-named',
    checks: 'Design work, no project named, so it asks',
    title: 'Design crit',
    people: ['Mei'],
    summary: `- Reviewed headings across the work in progress.
- Agreed to use a serif typeface for all headings from now on.`,
    count: 1,
    places: [[0]],
    why: 'none'
  },
  {
    id: 'changed-decision',
    checks: 'An earlier decision changed, with why',
    title: 'Harbor beta check-in',
    people: ['Ravi', 'Mei'],
    summary: `- The Harbor beta was set to close this Friday.
- Because sign-ups were broken for most of last week, the team agreed to keep the beta open two more weeks.`,
    count: 1,
    places: [[1]],
    why: 'some'
  },
  {
    id: 'why-in-notes',
    checks: 'The why is only in Noor’s notes',
    title: 'Harbor onboarding review',
    people: ['Mei'],
    summary: `- Decided to skip the welcome tour for people invited by a teammate.`,
    notes: `skip tour for invited ppl, their teammate already shows them around`,
    count: 1,
    places: [[1, 1]],
    why: 'some'
  },
  {
    id: 'many',
    checks: 'Five decisions in one meeting',
    title: 'Autumn launch go / no-go',
    people: ['Jules', 'Ravi', 'Mei'],
    summary: `- Launch date confirmed: October 14.
- The website gets a countdown on the home page until launch day.
- Ads start one week before launch, on short videos only.
- The launch email goes to beta users first, a day early.
- Press kit stays as it is.
- Open: whether to do a launch event. Jules to look into venues.`,
    count: [4, 6],
    places: [[2]]
  }
]

export const range = (m: Meeting): [number, number] =>
  typeof m.count === 'number' ? [m.count, m.count] : m.count
