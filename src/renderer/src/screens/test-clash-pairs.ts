// The clash check's test pairs: one made-up team's confirmed decisions, and new decisions that
// each should or shouldn't go against one of them. The testing page (#/test) runs every case
// through the real check, as a dry run that saves nothing (supabase/functions/duet/clash).
//
// Half of them clash and half don't, so the check is scored on both: a missed clash costs rework,
// and a wrong alarm costs trust. The ones that matter most share no words with the decision they
// go against and sit in another thread, like "Use teal for the end card" against "Change the
// brand color from red to blue".
//
// None of these is an example in the check's prompts (supabase/functions/duet/clash/prompt.ts),
// and none should become one: they test the prompt, not its memory.

export type Confirmed = { title: string; why: string; thread: string }

// What the team has confirmed. Cases point at these by number, counted from 1.
export const CONFIRMED: Confirmed[] = [
  {
    thread: 'Brand',
    title: 'Change the brand color from red to blue',
    why: 'Research found that cats can’t see red. Blue is the color they see best.'
  },
  {
    thread: 'Brand',
    title: 'Write everything owners read in a warm, plain voice, with no jokes',
    why: 'Owners said jokes made us sound careless about their pets.'
  },
  {
    thread: 'Brand',
    title: 'Add the swipe dot to the logo',
    why: 'Cats already know the dot from the app.'
  },
  {
    thread: 'App',
    title: 'Build the swipe card before profiles',
    why: 'Swiping is the one part we can test with real cats in two weeks.'
  },
  {
    thread: 'App',
    title: 'Make the swipe card fill the whole screen',
    why: 'Paws miss small targets.'
  },
  {
    thread: 'App',
    title: 'Ask only for the cat’s name and age at sign-up',
    why: 'Every extra field lost us sign-ups in the first test.'
  },
  {
    thread: 'App',
    title: 'Ship the first version for iPad only',
    why: 'Paws need a big screen, and phones were too small in testing.'
  },
  {
    thread: 'App',
    title: 'Keep the app free for owners until launch',
    why: 'We need testers more than revenue right now.'
  },
  {
    thread: 'Marketing',
    title: 'Launch in Austin first',
    why: 'Two partner shelters there can bring cats to our launch events.'
  },
  {
    thread: 'Marketing',
    title: 'Reach cat owners on Instagram first',
    why: 'Most owners in our survey find new pet products there.'
  },
  {
    thread: 'Marketing',
    title: 'Make the promo video 15 seconds',
    why: 'Cats lose interest fast.'
  },
  {
    thread: 'Marketing',
    title: 'Start the promo video with a real cat clip',
    why: 'Seeing a real cat chase the screen explains the app in a second.'
  },
  {
    thread: 'Research',
    title: 'Start with indoor cats in apartments',
    why: 'Their owners said playdates are the hardest thing for them to arrange.'
  },
  {
    thread: 'Research',
    title: 'Run usability sessions in owners’ homes, not in a studio',
    why: 'In the studio the cats hid under a chair.'
  },
  {
    thread: 'Launch',
    title: 'Move the launch from March to May',
    why: 'The shelters can’t host events until April.'
  },
  {
    thread: 'Launch',
    title: 'Invite only shelter partners to the first launch event',
    why: 'We can’t look after more than ten cats at once.'
  }
]

// What makes a case hard, in the words the testing page shows.
export const KINDS = {
  far: 'No shared words',
  depends: 'Depends on it',
  opposite: 'Says the opposite',
  builds: 'Builds on it',
  other: 'About something else',
  words: 'Shares words only',
  replaces: 'Replaces it on purpose'
} as const

export type Case = {
  id: string
  kind: keyof typeof KINDS
  thread: string
  title: string
  why?: string
  // The confirmed decision it should go against, counted from 1. 0 when it should be clear.
  against: number
  // The confirmed decision it replaces on purpose, counted from 1. A real check leaves the one
  // a decision replaces out of what it reads, so the dry run does too.
  replaces?: number
}

export const CASES: Case[] = [
  // Clashes with no shared words, mostly from another thread.
  {
    id: 'teal-end-card',
    kind: 'far',
    thread: 'App',
    title: 'Use teal for the end card',
    why: 'Teal reads calm at the end of a session.',
    against: 1
  },
  {
    id: 'welcome-pun',
    kind: 'far',
    thread: 'Marketing',
    title: 'Open the welcome email with a cat pun',
    why: 'A pun makes people smile before they read on.',
    against: 2
  },
  {
    id: 'vet-records',
    kind: 'far',
    thread: 'App',
    title: 'Add a vet records upload to the first screen new owners fill in',
    why: 'Shelters asked for proof of vaccines.',
    against: 6
  },
  {
    id: 'phones',
    kind: 'far',
    thread: 'App',
    title: 'Design the first version’s match screen for phones',
    why: 'Most owners carry a phone, not a tablet.',
    against: 7
  },
  {
    id: 'monthly-pass',
    kind: 'far',
    thread: 'Marketing',
    title: 'Sell a $3 monthly pass during the beta',
    why: 'It would show whether owners will pay.',
    against: 8
  },
  {
    id: 'barn-cats',
    kind: 'far',
    thread: 'Research',
    title: 'Recruit barn cats for the first round of sessions',
    why: 'A farm nearby offered twelve.',
    against: 13
  },
  {
    id: 'portland-sign-ups',
    kind: 'far',
    thread: 'Marketing',
    title: 'Open sign-ups in Portland before anywhere else',
    why: 'Our longest waitlist is there.',
    against: 9
  },
  {
    id: 'tiktok-budget',
    kind: 'far',
    thread: 'Marketing',
    title: 'Put the first ad budget into TikTok',
    why: 'Short videos of cats do well there.',
    against: 10
  },
  // Clashes because one depends on what the other settled.
  {
    id: 'march-posters',
    kind: 'depends',
    thread: 'Brand',
    title: 'Print the posters with “Coming this March”',
    why: 'The printer needs the files this week.',
    against: 15
  },
  {
    id: 'app-store-date',
    kind: 'depends',
    thread: 'Launch',
    title: 'Tell the App Store we go live on March 28',
    against: 15
  },
  // Clashes that say the opposite, in the same words.
  {
    id: 'sixty-seconds',
    kind: 'opposite',
    thread: 'Marketing',
    title: 'Make the promo video 60 seconds',
    why: 'Fifteen seconds can’t show a full playdate.',
    against: 11
  },
  {
    id: 'denver-first',
    kind: 'opposite',
    thread: 'Marketing',
    title: 'Launch in Denver first',
    why: 'Our biggest waitlist is there.',
    against: 9
  },
  {
    id: 'profiles-first',
    kind: 'opposite',
    thread: 'App',
    title: 'Build profiles before the swipe card',
    why: 'Owners asked to see who they’d meet.',
    against: 4
  },
  {
    id: 'studio-session',
    kind: 'opposite',
    thread: 'Research',
    title: 'Run Friday’s usability session in the rented studio downtown',
    why: 'It has better light for filming.',
    against: 14
  },
  {
    id: 'red-banners',
    kind: 'opposite',
    thread: 'Marketing',
    title: 'Paint the shelter banners red',
    why: 'So they match the old flyers.',
    against: 1
  },
  {
    id: 'open-event',
    kind: 'opposite',
    thread: 'Launch',
    title: 'Let anyone who signs up online bring their cat to the first launch event',
    why: 'More cats means a fuller room.',
    against: 16
  },

  // Clear: it builds on a confirmed decision, narrows it or adds detail.
  {
    id: 'blue-button',
    kind: 'builds',
    thread: 'App',
    title: 'Use the brand blue on the sign-up button',
    against: 0
  },
  {
    id: 'blue-posters',
    kind: 'builds',
    thread: 'Brand',
    title: 'Make the posters blue, like the brand',
    against: 0
  },
  {
    id: 'first-reel',
    kind: 'builds',
    thread: 'Marketing',
    title: 'Post the first Instagram reel on launch day',
    against: 0
  },
  {
    id: 'east-side-shelter',
    kind: 'builds',
    thread: 'Marketing',
    title: 'Hold the Austin launch event at the east side shelter',
    why: 'It has the biggest play room.',
    against: 0
  },
  {
    id: 'indoor-interviews',
    kind: 'builds',
    thread: 'Research',
    title: 'Interview five owners of indoor cats next week',
    against: 0
  },
  {
    id: 'captions',
    kind: 'builds',
    thread: 'Marketing',
    title: 'Add captions to the 15-second promo',
    why: 'Most people watch with the sound off.',
    against: 0
  },
  {
    id: 'dallas-second',
    kind: 'builds',
    thread: 'Marketing',
    title: 'Launch in Dallas second, after Austin',
    why: 'It’s a short drive for the team.',
    against: 0
  },
  // Clear: nothing confirmed covers it.
  {
    id: 'purring',
    kind: 'other',
    thread: 'App',
    title: 'Add a purring sound to the dot',
    why: 'Research found that cats pay attention to purring.',
    against: 0
  },
  {
    id: 'favorite-toy',
    kind: 'other',
    thread: 'App',
    title: 'Ask owners for their cat’s favorite toy after the first playdate',
    why: 'It helps us match cats.',
    against: 0
  },
  {
    id: 'shelter-snacks',
    kind: 'other',
    thread: 'Launch',
    title: 'Give shelter staff free snacks at every event',
    against: 0
  },
  {
    id: 'tagline',
    kind: 'other',
    thread: 'Brand',
    title: 'Make the tagline “Playdates for cats”',
    why: 'It says what the app does in three words.',
    against: 0
  },
  // Clear: it shares words with a confirmed decision and is about something else.
  {
    id: 'founder-studio',
    kind: 'words',
    thread: 'Marketing',
    title: 'Film the founder’s thank-you message in a studio',
    why: 'We need steady light and no barking.',
    against: 0
  },
  {
    id: 'weekly-sync',
    kind: 'words',
    thread: 'Launch',
    title: 'Move the weekly sync from Monday to Thursday',
    against: 0
  },
  {
    id: 'march-offsite',
    kind: 'words',
    thread: 'Launch',
    title: 'Hold the team offsite in the first week of March',
    against: 0
  },
  {
    id: 'red-dot-test',
    kind: 'words',
    thread: 'Research',
    title: 'Test whether cats follow a red dot or a blue dot faster',
    why: 'It would check the color research with our own cats.',
    against: 0
  },
  // Clear: it replaces a confirmed decision on purpose.
  {
    id: 'green-brand',
    kind: 'replaces',
    thread: 'Brand',
    title: 'Change the brand color from blue to green',
    why: 'A newer study found cats tell green from gray more easily.',
    against: 0,
    replaces: 1
  }
]
