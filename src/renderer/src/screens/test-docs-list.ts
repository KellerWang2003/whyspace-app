// Docs follow decisions: made-up decisions of a made-up team, the docs they should be read against, and what
// Whyspace should find. The testing page (#/test) runs each through the real jobs as a dry run that saves nothing:
// the reads through the docs job (supabase/functions/duet/docs), the updates through Update with Bobbin's
// (supabase/functions/duet/fix-doc).
//
// A doc reaches a decision when it talks about what the decision settles, and it's out of date when it still says
// something the decision settled another way. Sharing a word isn't reaching it, and a doc that leaves the matter open,
// or names the old choice to say why it changed, isn't out of date.
//
// None of these is an example in the jobs' prompts, and none should become one: they test the prompts, not their
// memory.

export type DocCase = {
  id: string
  // What it checks, in a few words.
  checks: string
  decision: { title: string; why?: string; was?: string; thread?: string }
  docs: {
    name: string
    body: string
    // Whether it should reach the decision, and be out of date with it.
    reaches: boolean
    behind?: boolean
    // A word "Still says …" should carry, when it's out of date.
    word?: string
  }[]
}

export const DOC_CASES: DocCase[] = [
  {
    id: 'price',
    checks: 'A price that changed',
    decision: {
      title: 'Charge $9 a month for the Plus plan',
      was: 'Charge $7 a month for the Plus plan',
      thread: 'Pricing'
    },
    docs: [
      {
        name: 'Plans page copy',
        body: '# Plans\n\nFree keeps your last 30 days.\n\nPlus is $7 a month and keeps everything, forever.',
        reaches: true,
        behind: true,
        word: '$7'
      },
      {
        name: 'Hiring plan',
        body: 'We hire one designer in spring and one engineer in summer.',
        reaches: false
      }
    ]
  },
  {
    id: 'follows',
    checks: 'A doc that already follows it',
    decision: { title: 'Ship the Android app on March 3', thread: 'Launch' },
    docs: [
      {
        name: 'Launch checklist',
        body: '- Android goes out on March 3.\n- Press kit ready the week before.\n- Support rota for launch week.',
        reaches: true,
        behind: false
      }
    ]
  },
  {
    id: 'history',
    checks: 'The old choice named only to say why it changed',
    decision: {
      title: 'Use Postgres for the main database',
      was: 'Use MongoDB for the main database'
    },
    docs: [
      {
        name: 'Architecture notes',
        body: 'We moved from MongoDB to Postgres in May, since the reports needed joins. Everything new goes in Postgres.',
        reaches: true,
        behind: false
      }
    ]
  },
  {
    id: 'word',
    checks: 'A shared word isn’t reaching it',
    decision: { title: 'Rename the Teams page to Groups', was: 'Keep the Teams page name' },
    docs: [
      {
        name: 'Offsite agenda',
        body: 'The whole team meets on Friday at 10 to plan the quarter. Lunch is booked for noon.',
        reaches: false
      },
      {
        name: 'Navigation spec',
        body: 'The sidebar lists Home, Teams and Settings, in that order.',
        reaches: true,
        behind: true,
        word: 'Teams'
      }
    ]
  },
  {
    id: 'open',
    checks: 'A doc that leaves it open',
    decision: { title: 'Refund anyone who asks within 14 days', thread: 'Support' },
    docs: [
      {
        name: 'Support FAQ draft',
        body: '**Can I get a refund?** How long people have to ask is still being worked out.',
        reaches: true,
        behind: false
      }
    ]
  },
  {
    id: 'process',
    checks: 'A way of working that changed',
    decision: {
      title: 'Send invoices automatically on the 1st of each month',
      why: 'Sending them by hand took Ana a day each month.',
      was: 'Finance sends invoices by hand'
    },
    docs: [
      {
        name: 'Finance handbook',
        body: 'At the end of each month, Ana sends every invoice by hand from the billing account.',
        reaches: true,
        behind: true,
        word: 'hand'
      },
      {
        name: 'Brand guide',
        body: 'Our green is for buttons only. Headings use the serif.',
        reaches: false
      }
    ]
  },
  {
    id: 'two',
    checks: 'One doc behind, one following',
    decision: {
      title: 'Onboarding has three steps',
      was: 'Onboarding has five steps',
      thread: 'Onboarding'
    },
    docs: [
      {
        name: 'Onboarding flow spec',
        body: 'The flow has five steps: name, photo, interests, friends and notifications.',
        reaches: true,
        behind: true,
        word: 'five'
      },
      {
        name: 'Release notes 2.0',
        body: 'Onboarding is down to three steps, so new people get in faster.',
        reaches: true,
        behind: false
      }
    ]
  },
  {
    id: 'scope',
    checks: 'Something taken out of a plan',
    decision: { title: 'Leave dark mode out of version 1' },
    docs: [
      {
        name: 'Roadmap',
        body: '## Version 1\n- Offline sync\n- Dark mode\n- Sharing\n\n## Version 2\n- Teams',
        reaches: true,
        behind: true,
        word: 'dark mode'
      },
      {
        name: 'Icon guidelines',
        body: 'Icons are 24 pixels with a 1.5 pixel line.',
        reaches: false
      }
    ]
  },
  {
    id: 'elsewhere',
    checks: 'Nothing about it in the docs',
    decision: { title: 'Move the weekly check-in to Tuesdays' },
    docs: [
      {
        name: 'Plans page copy',
        body: 'Plus is $9 a month and keeps everything, forever.',
        reaches: false
      }
    ]
  },
  {
    id: 'other-words',
    checks: 'The same thing in other words',
    decision: { title: 'The free trial lasts 30 days' },
    docs: [
      {
        name: 'Welcome email',
        body: 'Welcome! Your trial runs for 30 days, so there’s plenty of time to look around.',
        reaches: true,
        behind: false
      }
    ]
  }
]

// Update with Bobbin: a doc out of date with its decisions, and what the update must do. `gone` must leave the doc,
// `now` must be in it, and `keep` must stay word for word.
export type FixCase = {
  id: string
  checks: string
  name: string
  body: string
  decisions: { title: string; why?: string; was?: string; still_says: string }[]
  gone: string[]
  now: string[]
  keep: string[]
}

export const FIX_CASES: FixCase[] = [
  {
    id: 'price',
    checks: 'Changes the price and nothing else',
    name: 'Plans page copy',
    body: '# Plans\n\nFree keeps your last 30 days.\n\nPlus is $7 a month and keeps everything, forever.\n\n## Questions\n\n**Can I switch later?** Yes, any time.',
    decisions: [
      {
        title: 'Charge $9 a month for the Plus plan',
        was: 'Charge $7 a month for the Plus plan',
        still_says: 'Still says $7 a month'
      }
    ],
    gone: ['$7'],
    now: ['$9'],
    keep: ['Free keeps your last 30 days.', '**Can I switch later?** Yes, any time.']
  },
  {
    id: 'list',
    checks: 'Takes an item out of a list',
    name: 'Roadmap',
    body: '## Version 1\n\n- Offline sync\n- Dark mode\n- Sharing\n\n## Version 2\n\n- Teams',
    decisions: [
      {
        title: 'Leave dark mode out of version 1',
        still_says: 'Still says dark mode is in version 1'
      }
    ],
    gone: ['- Dark mode\n- Sharing'],
    now: ['- Offline sync'],
    keep: ['## Version 2', '- Teams']
  },
  {
    id: 'picture',
    checks: 'Keeps a picture where it was',
    name: 'Onboarding flow spec',
    body: 'The flow has five steps: name, photo, interests, friends and notifications.\n\n![The flow](pictures/00000000-0000-4000-8000-000000000000/0f3c.png)\n\nEach step fits on one screen.',
    decisions: [
      {
        title: 'Onboarding has three steps: name, interests and friends',
        was: 'Onboarding has five steps',
        still_says: 'Still says the flow has five steps'
      }
    ],
    gone: ['five steps'],
    now: ['three'],
    keep: [
      '![The flow](pictures/00000000-0000-4000-8000-000000000000/0f3c.png)',
      'Each step fits on one screen.'
    ]
  },
  {
    id: 'two',
    checks: 'Follows two decisions at once',
    name: 'Finance handbook',
    body: '## Invoices\n\nAt the end of each month, Ana sends every invoice by hand.\n\n## Refunds\n\nRefunds are decided case by case.\n\n## Payroll\n\nPayroll runs on the 25th.',
    decisions: [
      {
        title: 'Send invoices automatically on the 1st of each month',
        was: 'Finance sends invoices by hand',
        still_says: 'Still says Ana sends every invoice by hand'
      },
      {
        title: 'Refund anyone who asks within 14 days',
        still_says: 'Still says refunds are decided case by case'
      }
    ],
    gone: ['by hand', 'case by case'],
    now: ['1st', '14 days'],
    keep: ['## Payroll', 'Payroll runs on the 25th.']
  }
]
