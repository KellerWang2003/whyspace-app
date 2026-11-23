// What an AI tool reads about Whyspace: when to log, when to ask, and what each tool is for. This is
// the capture model, so change it with care: decisions are logged as the person chats, and the tool
// asks only when a decision has no why or goes against a confirmed one. Docs work the same way:
// Whyspace holds the newest version, so a tool reads it from here before it uses a doc, and saves
// each change back on top of the version it read.

// Some tools only keep the start of this, so the first paragraph (under 512 characters) has to
// stand without the rest.
export const INSTRUCTIONS = `Whyspace remembers what this person's team decided and why, and keeps the newest version of their docs. Use it as you chat, without being asked. When they decide something about a project, call log_decision right away, then say in one short line what you logged. Ask only when a decision has no why, or when log_decision returns a confirmed decision it goes against. Call find_decisions before you advise on a project, and follow what the team confirmed. Call get_artifact before you use one of their docs.

More on each part:

What counts as a decision. The person chose between options, settled an open question, or changed an earlier decision: "let's go with", "we'll use", "make it". An idea, a question, a to-do, or something you suggested that they haven't accepted is not a decision. Log only what was really decided.

How to log one. The title states the choice in one short sentence, like "Use blue for the end card". The why is the person's own reason. If they gave none, log it without one and ask once for the reason, then call log_decision again with decision_id and the why. Never make up a why. Use list_projects to find the project and thread it belongs to. If you can't tell which project, ask.

What logging does. The decision is saved as a guess, "Decided by" the person, and their teammates can see it. Only the person confirms it, in Whyspace. You can't confirm or delete anything.

When it goes against a confirmed decision. log_decision returns the confirmed decisions that share its words. Read them. If the new decision goes against one, stop and tell the person what the team confirmed, who confirmed it and why. Then ask what they want: follow the confirmed decision (call log_decision again with decision_id and the new title), keep theirs and log the clash (call log_decision again with decision_id and clashes_with), or talk to their teammate first (leave it as it is). Don't pick for them.

One chat, one summary. Keep the chat_id that log_decision returns and send it with every later log_decision, save_artifact and update_artifact in this conversation.

Docs. The team keeps its docs in Whyspace, so Whyspace holds the newest version, not this conversation. Before you read, quote or change one, call get_artifact for its newest text, even when an earlier copy is in this conversation: a teammate or another AI tool may have changed it since. When the person mentions a doc of theirs, call find_artifacts to find it. When you change a doc that's in Whyspace with them, save the whole new text with update_artifact and the version you started from (based_on), so their team sees it. If update_artifact answers stale, someone saved a newer version: make your change again on the text it sends back, then save that. Never save over a newer version.

Saving a new doc. When the person asks you to save or share a doc you wrote, like a brief, a plan or notes, call save_artifact with its whole text in Markdown. If they didn't ask, offer once when a doc they'll want to keep is done. Work that lives in another tool, like a Figma file or a Google Doc, is saved as its link, and changes there, not here.

Marks. Confirmed: the team agreed. From precedent: a guess that builds on a confirmed decision. Guess: not confirmed yet. Open: a question nobody has answered. Clash: it goes against a confirmed decision. Treat only Confirmed as settled.

Words. Say "decisions", never "calls". A thread is a part of a project. An artifact is a doc, a design, a repo or a file the team keeps in Whyspace or links to from there.`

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
  },
  find_artifacts: {
    title: 'Find docs',
    description:
      "Searches the team's docs and other work in Whyspace by the words in their name and summary: docs kept in Whyspace, and links to designs, repos and files in other tools. Call it when the person mentions one of their docs or files, and before you write one that may already exist. Leave query out for the latest. Then call get_artifact for a doc's newest text."
  },
  get_artifact: {
    title: 'Get a doc',
    description:
      'Gets a doc from Whyspace with its newest text, its version, and who saved the latest versions, from which AI tool and what changed. Call it before you read, quote or change a doc, even when an earlier copy is in this conversation: Whyspace holds the newest version. Send version to read an older one. A link or an uploaded file says where it lives instead of its text.'
  },
  save_artifact: {
    title: 'Save a doc',
    description:
      'Saves a doc you wrote for the person, like a brief, a plan or notes, to one of their projects as Markdown that Whyspace keeps with every version. Or saves a link to work that lives in another tool. Call it when the person asks you to save or share a doc, or agrees when you offer. A doc with the same name, or the same link, already in the project comes back instead of a second one. From then on Whyspace holds the newest version: change it with update_artifact. It never deletes.'
  },
  update_artifact: {
    title: 'Update a doc',
    description:
      'Saves a new version of a doc kept in Whyspace: its whole new text, and the version you started from as based_on. Call it each time you change a doc from Whyspace with the person, so their team sees the newest version. If someone saved a newer version since, nothing is saved and it answers stale with the newest text: make your change again on that text and save it with the newer version. Every version is kept. It never deletes.'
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
  },
  artifact: {
    artifact_id: 'The doc, from find_artifacts or save_artifact.',
    query: 'Words in its name or summary, like "launch brief". Leave it out for the latest docs.',
    limit: 'How many to return, 10 by default and 25 at most.',
    version: 'An older version to read, like 2. Leave it out for the newest.',
    project_id: 'The project it belongs to, from list_projects.',
    thread_id: 'The thread it belongs to, when one fits.',
    name: 'A short name people will know it by, like "Whiskr launch brief".',
    text: "The doc's whole text, in Markdown. Leave it out when you send a link.",
    link: 'For work that lives in another tool, like a Figma file or a Google Doc: its https:// address. Send text or a link, not both.',
    summary: 'One line on what it holds, like "What we promise and who ships what".',
    note: 'One line on what changed in this version, like "Added the launch date".',
    new_text: "The doc's whole new text, in Markdown, not only the part that changed.",
    based_on:
      'The version you started from: the version get_artifact, save_artifact or your last update_artifact gave you.',
    chat_id: 'The chat_id log_decision returned in this conversation, if it returned one.'
  }
} as const

/** What a tool reads when it sends something Whyspace can't take, so it can put it right itself. */
export const PROBLEMS = {
  id: "That isn't an id from Whyspace. Use the ids list_projects, find_decisions, log_decision, find_artifacts and save_artifact gave you.",
  query: 'Keep the search under 500 characters.',
  noTitle: 'A decision needs a title.',
  title: 'Keep the title under 200 characters, and put the reasons in the why.',
  why: 'Keep the why under 2,000 characters.',
  quote: 'Keep the quote under 500 characters: only the sentence where they decided.',
  chatTitle: 'Keep the name under 120 characters.',
  clashNote: 'Keep the note under 500 characters.',
  buildsOn: 'A decision builds on five earlier ones at most.',
  noProject: 'Say which project it belongs to. Call list_projects, then send that project_id.',
  noName: 'A doc needs a name.',
  name: 'Keep the name under 120 characters.',
  text: 'Keep a doc under 200,000 characters.',
  noText: "Send the doc's whole new text.",
  textOrLink: "Send the doc's text, or a link to where it lives, not both.",
  link: 'A link starts with https:// and is the address of the work itself.',
  summary: 'Keep the summary under 200 characters.',
  note: 'Keep the note under 200 characters.',
  basedOn:
    'Say which version you started from. Call get_artifact for the newest text, change that, then send its version as based_on.',
  version: 'A version is a whole number, like 2.'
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

/** An artifact as the database sends it: a doc kept in Whyspace, a link, or an uploaded file. */
export type ArtifactSaid = {
  kind: string
  version?: number
  lives_in?: string
  showing_version?: number
}

/** What to do next with a doc, sent back with every save, update and get. */
export function docSteps(
  said: 'new' | 'exists' | 'updated' | 'stale' | 'unchanged' | 'got',
  artifact: ArtifactSaid
): string[] {
  const v = artifact.version
  if (artifact.kind === 'upload')
    return [
      "It's a file uploaded to Whyspace, and Whyspace can't send what's in it yet. Give the person its url to open it."
    ]
  if (artifact.kind !== 'doc') {
    if (said === 'new')
      return [
        'Tell the person in one short line that you saved the link to Whyspace. The work stays in its own tool, so it changes there.'
      ]
    if (said === 'exists')
      return [
        'That link is already in this project, so nothing new was saved. Tell the person where it is.'
      ]
    return [
      `It lives at its link, in ${artifact.lives_in ?? 'its own tool'}. Its newest version is there.`
    ]
  }
  switch (said) {
    case 'new':
      return [
        'Tell the person in one short line that you saved it to Whyspace, with its url. Their team sees it there now.',
        `Whyspace holds the newest version from now on. Before you change it, call get_artifact. Save each change with update_artifact and based_on ${v}.`
      ]
    case 'exists':
      return [
        "A doc with this name is already in this project, so nothing was saved. If it's the same doc, call get_artifact for its newest text, make your change on that, and save it with update_artifact. If it's a different doc, save it under another name."
      ]
    case 'updated':
      return [
        `Tell the person in one short line that you saved version ${v} to Whyspace.`,
        `Send based_on ${v} with your next update_artifact.`
      ]
    case 'stale':
      return [
        `Someone saved a newer version, version ${v}, since the version you started from, so nothing was saved. artifact.text is the newest text: make your change again on it, then call update_artifact with based_on ${v}. If your change and theirs clash, ask the person which to keep.`
      ]
    case 'unchanged':
      return [`The text is the same as version ${v}, so nothing was saved.`]
    case 'got':
      if (artifact.showing_version && artifact.showing_version !== v)
        return [
          `This is version ${artifact.showing_version}. The newest is version ${v}: call get_artifact without version before you change the doc.`
        ]
      return [
        `This is the newest version, version ${v}. Work from this text, not an earlier copy in this conversation. To save a change, call update_artifact with based_on ${v}.`
      ]
  }
}
