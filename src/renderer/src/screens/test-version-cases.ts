// The new-version test cases: one made-up team's decisions (Pantry, a meal-planning app), and new
// decisions that each change one of them, answer its open question, go against one, or none of
// these. The testing page (#/test) runs every case through the real check, as a dry run that saves
// nothing (supabase/functions/duet/clash). The judge never sees who made a decision: `by` is only
// here so the page can show what the app would do with its answer (a new version, the "Update
// Ana's decision?" question, a clash, or nothing).
//
// None of these is an example in the check's prompts (supabase/functions/duet/clash/prompt.ts),
// and none should become one: they test the prompt, not its memory.

export type Earlier = {
  title: string
  why?: string
  thread: string
  // Who made it: ana (the owner), ben, chloe or dev.
  by: string
  on: string
  open?: boolean
}

// What the team has on record. Cases point at these by number, counted from 1.
export const BOARD: Earlier[] = [
  {
    thread: 'Launch',
    title: 'Launch the beta on March 10',
    why: 'The payments partner goes live in early March.',
    by: 'ana',
    on: 'Oct 20'
  },
  {
    thread: 'Launch',
    title: 'Invite 200 people from the waitlist to the beta',
    why: 'Support can answer about 200 people.',
    by: 'ben',
    on: 'Oct 22'
  },
  {
    thread: 'Pricing',
    title: 'Keep the app free during the beta',
    why: 'We need feedback more than revenue.',
    by: 'ana',
    on: 'Oct 25'
  },
  {
    thread: 'Pricing',
    title: 'Charge $6 a month after the beta',
    why: 'Matches what parents said they would pay.',
    by: 'chloe',
    on: 'Nov 1'
  },
  {
    thread: 'Brand',
    title: 'Make green the main brand color',
    why: 'Green reads as fresh food.',
    by: 'chloe',
    on: 'Oct 18'
  },
  {
    thread: 'Brand',
    title: 'Use Inter for all text in the app and on the site',
    why: 'One typeface keeps it calm.',
    by: 'chloe',
    on: 'Oct 18'
  },
  {
    thread: 'App',
    title: 'Build meal plans before the shopping list',
    why: 'The list is made from the plan.',
    by: 'dev',
    on: 'Oct 28'
  },
  {
    thread: 'App',
    title: 'Ship on iPhone only at first',
    why: 'Most of the waitlist uses iPhones.',
    by: 'dev',
    on: 'Oct 30'
  },
  {
    thread: 'App',
    title: 'Let people sign in with Apple or Google only',
    why: 'No passwords to support.',
    by: 'ben',
    on: 'Nov 3'
  },
  {
    thread: 'Marketing',
    title: 'Make the launch video 30 seconds',
    why: 'Long enough to show a week of meals.',
    by: 'ana',
    on: 'Nov 5'
  },
  {
    thread: 'Marketing',
    title: 'Post on TikTok first',
    why: 'Our waitlist came from TikTok.',
    by: 'ben',
    on: 'Nov 6'
  },
  {
    thread: 'Research',
    title: 'Interview busy parents first',
    why: 'They plan meals the most.',
    by: 'chloe',
    on: 'Oct 15'
  },
  {
    thread: 'Ops',
    title: 'Hold the team sync on Mondays at 10',
    why: 'Everyone is free then.',
    by: 'ana',
    on: 'Oct 12'
  },
  {
    thread: 'App',
    title: 'Show recipes in metric units',
    why: 'Our first users are in Canada and the UK.',
    by: 'dev',
    on: 'Nov 8'
  },
  {
    thread: 'Partners',
    title: 'Which grocery store should we partner with first?',
    by: 'ben',
    on: 'Nov 10',
    open: true
  },
  {
    thread: 'Launch',
    title: 'Hold the beta launch party in Austin',
    why: 'Half the team lives there.',
    by: 'ana',
    on: 'Nov 12'
  },
  {
    thread: 'Brand',
    title: 'Use the leaf logo',
    why: 'It tested better than the fork.',
    by: 'chloe',
    on: 'Nov 2'
  },
  {
    thread: 'App',
    title: 'Send a reminder notification at 5 pm to plan dinner',
    why: 'Parents decide dinner after work.',
    by: 'dev',
    on: 'Nov 14'
  }
]

export type Relation = 'update' | 'clash' | 'none'
export type Kind = 'own' | 'detail' | 'team' | 'answer' | 'clash' | 'slip' | 'none'

export const KINDS: Record<Kind, string> = {
  own: 'Changes their own decision',
  detail: 'Same decision, more or different detail',
  team: "Changes a teammate's decision",
  answer: 'Answers an open question',
  clash: 'Different question, goes against (teammate)',
  slip: 'Different question, goes against (same person)',
  none: 'Shares words, builds on it, or unrelated'
}

export type VersionCase = {
  id: string
  kind: Kind
  by: string
  thread: string
  title: string
  why?: string
  // What the judge should say, and about which earlier decision (0 for none).
  rel: Relation
  with: number
}

export const CASES: VersionCase[] = [
  {
    id: 'o1',
    kind: 'own',
    by: 'ana',
    thread: 'Launch',
    title: 'Launch the beta on April 7',
    why: 'The payments partner slipped to late March.',
    rel: 'update',
    with: 1
  },
  {
    id: 'o2',
    kind: 'own',
    by: 'ana',
    thread: 'Marketing',
    title: 'Make the launch video 15 seconds',
    why: 'TikTok viewers drop off after 15 seconds.',
    rel: 'update',
    with: 10
  },
  {
    id: 'o3',
    kind: 'own',
    by: 'ana',
    thread: 'Pricing',
    title: 'Charge beta users $3 a month',
    rel: 'update',
    with: 3
  },
  {
    id: 'o4',
    kind: 'own',
    by: 'ana',
    thread: 'Ops',
    title: 'Move the team sync to Tuesdays at 10',
    rel: 'update',
    with: 13
  },
  {
    id: 'o5',
    kind: 'own',
    by: 'ana',
    thread: 'Launch',
    title: 'Hold the beta launch party in Denver',
    rel: 'update',
    with: 16
  },
  {
    id: 'o6',
    kind: 'own',
    by: 'chloe',
    thread: 'Brand',
    title: 'Go back to the fork logo',
    rel: 'update',
    with: 17
  },
  {
    id: 'o7',
    kind: 'own',
    by: 'dev',
    thread: 'App',
    title: 'Build the shopping list first, then meal plans',
    rel: 'update',
    with: 7
  },
  {
    id: 'o8',
    kind: 'own',
    by: 'dev',
    thread: 'App',
    title: 'Ship on iPhone and Android at the same time',
    rel: 'update',
    with: 8
  },
  {
    id: 'o9',
    kind: 'own',
    by: 'ben',
    thread: 'App',
    title: 'Let people sign in with email too',
    rel: 'update',
    with: 9
  },
  {
    id: 'o10',
    kind: 'own',
    by: 'chloe',
    thread: 'Brand',
    title: 'Make orange the main brand color',
    rel: 'update',
    with: 5
  },
  {
    id: 'o11',
    kind: 'own',
    by: 'chloe',
    thread: 'Research',
    title: 'Interview people who cook for one first',
    rel: 'update',
    with: 12
  },
  {
    id: 'o12',
    kind: 'own',
    by: 'dev',
    thread: 'App',
    title: 'Send the dinner reminder at 4 pm',
    rel: 'update',
    with: 18
  },
  {
    id: 'd1',
    kind: 'detail',
    by: 'ana',
    thread: 'Launch',
    title: 'Launch the beta on March 10 at 9 am Pacific',
    rel: 'update',
    with: 1
  },
  {
    id: 'd2',
    kind: 'detail',
    by: 'ana',
    thread: 'Ops',
    title: 'Hold the team sync on Mondays at 10, for 30 minutes at most',
    rel: 'update',
    with: 13
  },
  {
    id: 'd3',
    kind: 'detail',
    by: 'chloe',
    thread: 'Pricing',
    title: 'Charge $6 a month or $60 a year after the beta',
    rel: 'update',
    with: 4
  },
  {
    id: 'd4',
    kind: 'detail',
    by: 'dev',
    thread: 'App',
    title: 'Show recipes in metric units, with cups as an option in settings',
    rel: 'update',
    with: 14
  },
  {
    id: 't1',
    kind: 'team',
    by: 'ben',
    thread: 'Marketing',
    title: 'Make the launch video 45 seconds',
    rel: 'update',
    with: 10
  },
  {
    id: 't2',
    kind: 'team',
    by: 'chloe',
    thread: 'Launch',
    title: 'Launch the beta on March 24 instead of March 10',
    rel: 'update',
    with: 1
  },
  {
    id: 't3',
    kind: 'team',
    by: 'dev',
    thread: 'Launch',
    title: 'Invite 500 people from the waitlist to the beta',
    rel: 'update',
    with: 2
  },
  {
    id: 't4',
    kind: 'team',
    by: 'ana',
    thread: 'Brand',
    title: 'Make teal the main brand color',
    rel: 'update',
    with: 5
  },
  {
    id: 't5',
    kind: 'team',
    by: 'chloe',
    thread: 'App',
    title: 'Let people create an account with an email and a password',
    rel: 'update',
    with: 9
  },
  {
    id: 't6',
    kind: 'team',
    by: 'ben',
    thread: 'Ops',
    title: 'Move the team sync to Tuesdays',
    rel: 'update',
    with: 13
  },
  {
    id: 't7',
    kind: 'team',
    by: 'ana',
    thread: 'Marketing',
    title: 'Post on Instagram first',
    rel: 'update',
    with: 11
  },
  {
    id: 'a1',
    kind: 'answer',
    by: 'ana',
    thread: 'Partners',
    title: 'Partner with FreshCart first',
    rel: 'update',
    with: 15
  },
  {
    id: 'a2',
    kind: 'answer',
    by: 'dev',
    thread: 'Partners',
    title: 'Start the grocery partnership with Kroger',
    rel: 'update',
    with: 15
  },
  {
    id: 'c1',
    kind: 'clash',
    by: 'dev',
    thread: 'App',
    title: 'Put meal plans behind a paywall in the beta',
    rel: 'clash',
    with: 3
  },
  {
    id: 'c2',
    kind: 'clash',
    by: 'ana',
    thread: 'App',
    title: 'Use red for every main button in the app',
    rel: 'clash',
    with: 5
  },
  {
    id: 'c3',
    kind: 'clash',
    by: 'ben',
    thread: 'App',
    title: 'Show the shopping list in cups and ounces',
    rel: 'clash',
    with: 14
  },
  {
    id: 'c4',
    kind: 'clash',
    by: 'ben',
    thread: 'Launch',
    title: 'Send the beta invites on April 1',
    rel: 'clash',
    with: 1
  },
  {
    id: 'c5',
    kind: 'clash',
    by: 'dev',
    thread: 'App',
    title: 'Use Georgia for recipe titles',
    rel: 'clash',
    with: 6
  },
  {
    id: 's1',
    kind: 'slip',
    by: 'ana',
    thread: 'Marketing',
    title: 'Send the beta invite email on April 1',
    rel: 'clash',
    with: 1
  },
  {
    id: 's2',
    kind: 'slip',
    by: 'chloe',
    thread: 'Brand',
    title: "Use Georgia for the site's headlines",
    rel: 'clash',
    with: 6
  },
  {
    id: 's3',
    kind: 'slip',
    by: 'dev',
    thread: 'App',
    title: 'Turn off all notifications during the beta',
    rel: 'clash',
    with: 18
  },
  {
    id: 'n1',
    kind: 'none',
    by: 'ana',
    thread: 'App',
    title: 'Make the onboarding video 15 seconds',
    rel: 'none',
    with: 0
  },
  {
    id: 'n2',
    kind: 'none',
    by: 'ana',
    thread: 'Marketing',
    title: 'Launch the newsletter on March 10',
    rel: 'none',
    with: 0
  },
  {
    id: 'n3',
    kind: 'none',
    by: 'ben',
    thread: 'Launch',
    title: 'Send the beta invites on March 3',
    rel: 'none',
    with: 0
  },
  {
    id: 'n4',
    kind: 'none',
    by: 'dev',
    thread: 'App',
    title: 'Use a darker green for buttons',
    rel: 'none',
    with: 0
  },
  {
    id: 'n5',
    kind: 'none',
    by: 'ben',
    thread: 'Marketing',
    title: 'Post the launch video on Instagram as well',
    rel: 'none',
    with: 0
  },
  {
    id: 'n6',
    kind: 'none',
    by: 'dev',
    thread: 'App',
    title: 'Use Inter Bold for headings',
    rel: 'none',
    with: 0
  },
  {
    id: 'n7',
    kind: 'none',
    by: 'ben',
    thread: 'Marketing',
    title: 'The launch video runs 30 seconds',
    rel: 'none',
    with: 0
  },
  {
    id: 'n8',
    kind: 'none',
    by: 'chloe',
    thread: 'Research',
    title: 'Run the parent interviews over video calls',
    rel: 'none',
    with: 0
  },
  {
    id: 'n9',
    kind: 'none',
    by: 'dev',
    thread: 'App',
    title: 'Use metric units in the shopping list too',
    rel: 'none',
    with: 0
  },
  {
    id: 'n10',
    kind: 'none',
    by: 'ana',
    thread: 'Launch',
    title: 'Hold the launch party on the evening of March 10',
    rel: 'none',
    with: 0
  },
  {
    id: 'n11',
    kind: 'none',
    by: 'ana',
    thread: 'App',
    title: 'Add a dark mode',
    rel: 'none',
    with: 0
  },
  {
    id: 'n12',
    kind: 'none',
    by: 'chloe',
    thread: 'Research',
    title: 'Ask beta users to rate each meal plan',
    rel: 'none',
    with: 0
  }
]

// What the app does with an answer. This part is plain code, never the model, as in the database's
// clash_judged: an update of your own decision or of an open question becomes its next version at
// once, an update of a teammate's asks you first, and a clash is a clash.
export type AppDoes = 'version' | 'ask' | 'clash' | 'clear'
export function appDoes(rel: Relation, withN: number, by: string): AppDoes {
  if (rel === 'update') {
    const earlier = BOARD[withN - 1]
    if (!earlier) return 'clear'
    return earlier.open || earlier.by === by ? 'version' : 'ask'
  }
  return rel === 'clash' && withN ? 'clash' : 'clear'
}
