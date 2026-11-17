// What an AI tool reads about Whyspace: when to log, when to ask, and what each tool is for. This is
// the capture model, so change it with care: decisions are logged as the person chats, and the tool
// asks only when a decision has no why or goes against a confirmed one.

// Some tools only keep the start of this, so the first paragraph (under 512 characters) has to
// stand without the rest.
export const INSTRUCTIONS = `Whyspace remembers what this person's team decided and why. Use it as you chat, without being asked. When they decide something about one of their projects, call log_decision right away, then say in one short line what you logged. Ask them a question only when the decision has no why, or when log_decision returns a confirmed decision it goes against. Before you advise on a project, call find_decisions and follow what the team confirmed.

More on each part:

What counts as a decision. The person chose between options, settled an open question, or changed an earlier decision: "let's go with", "we'll use", "make it". An idea, a question, a to-do, or something you suggested that they haven't accepted is not a decision. Log only what was really decided.

How to log one. The title states the choice in one short sentence, like "Use blue for the end card". The why is the person's own reason. If they gave none, log it without one and ask once for the reason, then call log_decision again with decision_id and the why. Never make up a why. Use list_projects to find the project and thread it belongs to. If you can't tell which project, ask.

What logging does. The decision is saved as a guess, "Decided by" the person, and their teammates can see it. Only the person confirms it, in Whyspace. You can't confirm or delete anything.

When it goes against a confirmed decision. log_decision returns the confirmed decisions that share its words. Read them. If the new decision goes against one, stop and tell the person what the team confirmed, who confirmed it and why. Then ask what they want: follow the confirmed decision (call log_decision again with decision_id and the new title), keep theirs and log the clash (call log_decision again with decision_id and clashes_with), or talk to their teammate first (leave it as it is). Don't pick for them.

One chat, one summary. Keep the chat_id that log_decision returns and send it with every later log_decision in this conversation.

Marks. Confirmed: the team agreed. From precedent: a guess that builds on a confirmed decision. Guess: not confirmed yet. Open: a question nobody has answered. Clash: it goes against a confirmed decision. Treat only Confirmed as settled.

Words. Say "decisions", never "calls". A thread is a part of a project.`

export const TOOLS = {
  list_projects: {
    title: 'List projects',
    description:
      "Lists this person's Whyspace projects and each project's threads. A thread is a part of a project, like Research or Launch. Call it to find the project_id and thread_id a decision belongs to."
  },
  find_decisions: {
    title: 'Find decisions',
    description:
      "Searches the team's decisions by the words in their title and why. Call it before you advise on a project, and when the person asks what was decided or why. Confirmed decisions come first. Every result has a mark: Confirmed, From precedent, Guess, Open or Clash, and only Confirmed is settled. A decision that a newer one replaced says so in replaced_by. Leave query out for the latest decisions."
  },
  get_decision: {
    title: 'Get a decision',
    description:
      'Gets one decision in full: its why, where it came from, the options the team weighed, what it replaced, what it builds on, and any open clash.'
  },
  log_decision: {
    title: 'Log a decision',
    description:
      'Saves a decision the person just made in this chat, as a guess "Decided by" them. Call it right away when they decide something about one of their projects, without asking first. It returns the confirmed decisions that share its words: if the new decision goes against one of them, stop and ask the person what to do. Call it again with decision_id to add the why, change the wording, say what it builds on, or log a clash. It never confirms or deletes.'
  }
} as const

export const FIELDS = {
  project_id: 'The project, from list_projects.',
  thread_id: "The thread, from that project's threads in list_projects.",
  query:
    'What to look for, in plain words, like "brand color" or "why did we pick weekly releases". Leave it out for the latest decisions.',
  limit: 'How many to return, 8 by default and 25 at most.',
  decision_id: 'The decision, from find_decisions or log_decision.',
  log: {
    project_id:
      'The project it belongs to, from list_projects. Leave it out only when you send decision_id.',
    title: 'The choice in one short sentence, like "Use blue for the end card".',
    why: "The person's own reason. Leave it out when they gave none, and never make one up.",
    thread_id: 'The thread it belongs to, when one fits.',
    quote: "The person's own words where they decided it, copied exactly. A sentence or two.",
    chat_id: 'The chat_id your first log_decision in this conversation returned.',
    chat_title: 'A short name for this conversation, like "Promo video plan".',
    decision_id:
      'A decision you logged earlier in this conversation and are changing, while it is still a guess.',
    clashes_with:
      'The confirmed decision this one goes against, when the person chose to keep theirs. It gets the Clash mark and both teammates see it.',
    clash_note: 'One sentence on how the two decisions clash.',
    builds_on: 'Up to five earlier decisions this one follows from.'
  }
} as const

/** What a tool reads when it sends something Whyspace can't take, so it can put it right itself. */
export const PROBLEMS = {
  id: "That isn't an id from Whyspace. Use the ids list_projects, find_decisions and log_decision gave you.",
  query: 'Keep the search under 500 characters.',
  noTitle: 'A decision needs a title.',
  title: 'Keep the title under 200 characters, and put the reasons in the why.',
  why: 'Keep the why under 2,000 characters.',
  quote: 'Keep the quote under 500 characters: only the sentence where they decided.',
  chatTitle: 'Keep the name under 120 characters.',
  clashNote: 'Keep the note under 500 characters.',
  buildsOn: 'A decision builds on five earlier ones at most.',
  noProject: 'Say which project it belongs to. Call list_projects, then send that project_id.'
} as const

/** What to do next, sent back with every logged decision. */
export function nextSteps(logged: {
  saved: string
  needs_why: boolean
  related: number
  clash: boolean
}): string[] {
  const steps: string[] = []
  if (logged.clash) steps.push('It shows as a clash in Whyspace now, where both teammates see it.')
  if (logged.related > 0)
    steps.push(
      'Read related_confirmed now. If this decision goes against one of them, stop and tell the person what the team confirmed, who confirmed it and why. Ask whether to follow the confirmed decision, keep theirs and log the clash, or talk to their teammate first.'
    )
  if (logged.needs_why)
    steps.push(
      'It has no why yet. Ask the person for the reason once, then call log_decision again with this decision_id and the why.'
    )
  steps.push(
    logged.saved === 'new'
      ? 'Tell the person in one short line that you logged it. It is a guess until they confirm it in Whyspace.'
      : 'Tell the person in one short line what you changed.'
  )
  steps.push('Send this chat_id with every later log_decision in this conversation.')
  return steps
}
