// The workspace as the screens read it: people, projects, threads, decisions, knots and
// the rest, loaded from Supabase (lib/data.ts) and shaped like the wireframe's data, so its
// screens copy over as they are. The database's access rules decide what's in here:
// everything a query returns is something you may see, so nothing below filters by permission.
//
// You can be in several workspaces and the app shows one at a time. Everything loads for all
// of them, and the lists hold the one you're in (rowsIn), so switching is instant.
//
// The lists are replaced in place on every load. Screens read them during render and
// redraw when the data version changes (useDataVersion).
import { useSyncExternalStore } from 'react'
import { toast } from 'sonner'
import {
  acceptMyInvite,
  errorText,
  loadActivity,
  loadAiCredits,
  loadContextDocs,
  loadReach,
  loadWork,
  loadWorkspaceRows,
  signedLinks,
  updateProject,
  type ArtifactKindRow,
  type MyInvite,
  type WorkspaceRows
} from './data'
import {
  ageLabel,
  agoLabel,
  dayLabel,
  daysAgo,
  dayOnly,
  dueLabel,
  lengthLabel,
  meetingLabel,
  sinceLabel
} from './format'
import { demoSettled, isDemo, startDemoOnOpen } from './demo'
import { OPENED } from './links'
import { platform } from './platform'
import { sourceOfRow } from './artifact-sources'
import { supabase } from './supabase'
import { dayNumber, dayOfDate } from './days'

// ---- Shapes ---------------------------------------------------------------------

export type Person = {
  id: string
  name: string
  email: string
  role: string
  photo?: string
  // They have an account. The seed's mock people don't, so they can't own a workspace.
  signedIn?: boolean
  // They have limited access to the workspace showing: only the projects they were added to.
  limited?: boolean
  // They left the workspace showing, were removed from it or deleted their account. Their name
  // stays on what they did, and nothing new goes to them.
  left?: boolean
}

// A workspace you're in. It works like a Figma team: its members are in every project, and
// someone invited to one project has limited access, so they see only the projects they were
// added to and the people in them, and can't invite people or start projects. Its one owner, a
// member, also renames it, deletes it, removes people from it, changes who is a member, turns its
// AI on or off (`aiOn`) and can hand it to someone else. `limited` is your own access.
export type Workspace = {
  id: string
  name: string
  ownerId: string
  limited: boolean
  // Whyspace's AI answers in this workspace. The owner turns it off in Settings › General.
  aiOn: boolean
  // This month's AI credits, shared by everyone in the workspace, or null when they couldn't be read.
  credits: Credits | null
  // Whyspace's AI answers people: AI is on, and this month's credits aren't used up. Asking your
  // Bobbin, its replies in chats and Latest updates' sentences wait for next month without it.
  answersOn: boolean
  // Whyspace's AI keeps the team's record: AI is on, and the credits aren't a quarter over. Clash
  // checks, logging from chats and context docs go on past the credits until then.
  recordOn: boolean
}
// How much of this month's AI credits a workspace has used (the migration ai_credits). One credit is
// one cent of what Whyspace's AI cost. Settings › Plan shows it.
export type Credits = {
  plan: 'free' | 'pro' | 'pilot'
  // A month's credits, or null on a plan with no limit.
  allowance: number | null
  used: number
  // The day they start again, as YYYY-MM-DD.
  resetsOn: string
  // fine: under 90% used. low: 90% or more. out: all of them. stopped: a quarter over.
  state: 'fine' | 'low' | 'out' | 'stopped'
}

// The day the credits start again, like "Jan 1".
export const creditsResetDay = (credits: Credits): string => {
  const [y, m, d] = credits.resetsOn.split('-').map(Number)
  return new Date(y, m - 1, d).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })
}
// How much of the month's credits are used, as a whole percent that never rounds up to 100.
export const creditsUsedPercent = (credits: Credits): number =>
  credits.allowance ? Math.floor((credits.used / credits.allowance) * 100) : 0
// An invite that was emailed and hasn't been used yet.
export type Invite = {
  id: string
  email: string
  // The one project it lets them into, with limited access. Without one it's to the whole
  // workspace, and makes a member.
  project?: string
  // Who sent it.
  by: string
  at: string
  expires: string
}

export const initials = (name: string): string =>
  name
    .split(' ')
    .map((w) => w[0])
    .join('')
    .slice(0, 2)

// A decision is decided the moment it's logged, or it's an open question until someone decides it.
export type Status = 'decided' | 'open'

export const STATUS_LABEL: Record<Status, string> = {
  decided: 'Decided',
  open: 'Open'
}

export type Evidence = {
  kind: 'clip' | 'research' | 'test' | 'chat' | 'feedback' | 'meeting' | 'doc'
  label: string
  detail?: string
  artifact?: string
  url?: string
}
export type Reply = { who: string; text: string; when: string; at?: string }

export type Decision = {
  id: string
  project: string
  title: string
  // The thread it belongs to (its id). Empty when it isn't in a thread.
  part: string
  status: Status
  // Who logged it, or whose AI tool did. For an open question, who asked it.
  owner: string
  // Who decided it, by name.
  by?: string
  // The AI tool it came from: the one that logged it, or the chat a source quotes.
  tool?: string
  // The tool that logged it. Empty when a member logged it in Whyspace.
  loggedByTool?: string
  // The AI chat it was logged from (TOOL_CHATS), for the summary card. Only your own chats load.
  chat?: string
  when?: string
  // When the team decided it, and when it was logged (later, for a decision logged after the fact).
  at: string
  loggedAt: string
  why?: string
  was?: string
  snippet?: string
  due?: string
  // The day an open question should be answered by ("2026-10-30").
  dueOn?: string
  evidence?: Evidence[]
  options?: { title: string; why: string }[]
  replaces?: string
  clashes?: string
  clashId?: string
  // It may take the place of a teammate's decision (that one's id): "Update Ana's decision?" waits on
  // whoever made it (UPDATE_ASKS), and only they see it.
  updates?: string
  updateId?: string
  // It makes an exception to a rule of yours (that one's id): "Add this exception to your rule?" waits
  // on you (EXCEPTION_ASKS), and only you see it.
  exceptionTo?: string
  exceptionId?: string
  // It became the next version of this decision. It's archived, and its link opens that one.
  foldedInto?: string
  visual?: { before: string; after: string }
  replies?: Reply[]
  // Who decided it and when: whoever logged it, or whoever answered it as an open question.
  decidedBy?: string
  decidedAt?: string
  deciders?: string[]
  // The number of its newest version (DECISION_VERSIONS), from 1.
  version: number
  // When it was archived and who did it. Nobody for one archived before Whyspace kept who.
  archivedAt?: string
  archivedBy?: string
}

// One version of what a decision says, from V1. The database writes a version each time someone changes
// it; an edit by the same person within ten minutes folds into their last one.
export type DecisionVersion = {
  number: number
  title: string
  why?: string
  open: boolean
  // logged: V1. edited: someone changed it. decided: an open question got its answer. restored: someone
  // brought back an earlier version (restoredFrom).
  kind: 'logged' | 'edited' | 'decided' | 'restored'
  restoredFrom?: number
  // The new decision this version came from, when Whyspace saw it took this decision's place.
  foldedFrom?: string
  // V1 of a decision that was still a guess when every logged decision became decided (Nov 25).
  wasGuess: boolean
  // Who saved it, or whose AI tool did, and the tool. Nobody for someone whose account is gone.
  by?: string
  tool?: string
  at: string
}

export type Project = {
  id: string
  name: string
  brief: string
  members: string[]
  updated: string
  icon: string
  color: string
  pinned: boolean
  // Your place for it among your pinned projects, from 0; none until you drag it (app/pins.ts).
  pinPosition?: number
  archived: boolean
  // When it was archived and who did it, with the AI tool they did it through, if one. Nobody for a project archived
  // before Whyspace kept who.
  archivedAt?: string
  archivedBy?: string
  archivedTool?: string
  lastSeenAt?: string
  createdAt: string
  // Who started it. Nobody for a project whose starter's account is gone.
  createdBy?: string
}

// Knots: Open, In progress, Tied.
export type TaskStatus = 'todo' | 'prog' | 'done'
export type Priority = 'urgent' | 'high' | 'med' | 'low' | 'none'
export type Task = {
  id: string
  title: string
  project: string
  part: string
  // Who it's on. Empty when nobody has it yet.
  owner: string
  assignees?: string[]
  due: string
  dueOn?: string
  status: TaskStatus
  priority: Priority
  decision?: string
  description?: string
  comments?: { who: string; text: string; when: string }[]
  related?: { meetings?: string[]; decisions?: string[]; artifacts?: string[] }
  prompt?: string
  tool?: string
  isUpdate?: boolean
  createdBy?: string
  createdAt?: string
  // When it was tied, for Home's Latest updates. Empty while it's open.
  tiedAt?: string
}

export const TASK_STATUS_LABEL: Record<TaskStatus, string> = {
  todo: 'Open',
  prog: 'In progress',
  done: 'Done'
}
// A board's columns: one for each state a knot can be in, in the order it moves through them.
export const STATUS_BOARD: TaskStatus[] = ['todo', 'prog', 'done']
export const PRIORITY_LABEL: Record<Priority, string> = {
  urgent: 'Urgent',
  high: 'High',
  med: 'Medium',
  low: 'Low',
  none: 'No priority'
}

export type InboxKind = 'review' | 'change' | 'alert' | 'invite' | 'mention'
export const INBOX_KIND_LABEL: Record<InboxKind, string> = {
  review: 'Decisions to review',
  change: 'Changes for you',
  alert: 'Misalignment alerts',
  invite: 'Meeting invites',
  mention: 'Mentions'
}
export type InboxItem = {
  id: string
  kind: InboxKind
  from: string
  project: string
  summary: string
  time: string
  at: string
  unread: boolean
  done: boolean
  decision?: string
  body: string
  author: { kind: 'ai' | 'person'; name: string }
  source: string
  relatedArtifacts: { id: string; context: string; excerpt?: string }[]
  to?: string[]
  meeting?: {
    sessionId: string
    startsAt: string
    endsAt: string
    timezone: string
    agenda?: string
  }
  need?: 'decide' | 'do'
  task?: string
  touches?: string
  // Answers to pick from, each saving its decision.
  options?: { label: string; decision: string }[]
}

export type Session = {
  id: string
  project: string
  title: string
  host: string
  people: string[]
  status: 'Live' | 'Scheduled' | 'Ended'
  when: string
  startsAt: string
  endsAt: string
  length?: string
  agenda?: string
  repeats?: string
}

export type ArtifactKind = 'Prototype' | 'Figma' | 'Repo' | 'Doc' | 'AI output' | 'Sheet' | 'Video'
// Where an artifact lives (lib/artifact-sources.ts reads it from its address or file). Whyspace: an upload or pasted
// text, kept here; Markdown, Word and PDF are uploads (or links to such a file) by their type.
export type ArtifactSource =
  | 'Figma'
  | 'Google Docs'
  | 'Google Sheets'
  | 'Google Slides'
  | 'Google Drive'
  | 'GitHub'
  | 'Notion'
  | 'Miro'
  | 'Canva'
  | 'Loom'
  | 'Vercel'
  | 'Runway'
  | 'Claude'
  | 'ChatGPT'
  | 'Gemini'
  | 'Grok Build'
  | 'Grok'
  | 'Perplexity'
  | 'Markdown'
  | 'Word'
  | 'PDF'
  | 'Link'
  | 'Whyspace'
export type Artifact = {
  id: string
  project: string
  part: string
  name: string
  kind: ArtifactKind
  owner: string
  updated: string
  decisions: number
  meta: string
  // Text kept in Whyspace, as Markdown: pasted, or saved by an AI tool.
  text?: string
  // The AI tools that wrote in it, besides where it lives (app/artifact-doc.ts, logosOf).
  tools?: ArtifactSource[]
  // Every version of a doc kept in Whyspace, newest first: who saved each, from which AI tool, and what changed.
  versions?: DocVersion[]
  version?: string
  // When it last changed, for sorting newest first.
  at?: string
  // When it was added, so a card can say "Added" until it first changes.
  added?: string
  // The artifacts in its project it was built from, in the order someone said so (Built from, Nov 25).
  builtFrom?: string[]
  // Archived (Keller, Dec 6): when and by whom. An archived artifact leaves every list until someone restores it.
  archivedAt?: string
  archivedBy?: string
}

// One saved version of a doc (artifact_versions). Its text loads when someone opens it, unless it's here already.
export type DocVersion = {
  id: string
  number: number
  at: string
  // Who saved it, by themselves or through their AI tool.
  by?: string
  // The AI tool that saved it, like Claude or ChatGPT. Empty when a person saved it in Whyspace.
  tool?: string
  note?: string
  text?: string
}

export type Activity = {
  project: string
  who: string
  tool?: string
  aiDoing?: string
  doing: string
  part: string
  since: string
  state: 'active' | 'idle'
  artifact?: string
}

export type Thread = {
  id: string
  name: string
  // The id work items use to say which thread they're in (the same as `id`).
  part: string
  color: string
  colorName: string
  icon?: string
  archived?: boolean
  intent?: string
  position: number
}

// The context doc of a thread, or of a project when it has no `thread` (app/context-card.tsx): its newest version. Whyspace writes it, anyone in the project can edit it, and every version is kept.
export type ContextDoc = {
  id: string
  project: string
  thread?: string
  // Empty until someone or Whyspace writes the first version.
  body?: string
  // The newest version's number, from 1. 0 while nothing is written.
  number: number
  byWhyspace: boolean
  // Who wrote it, or whose sign-in asked Whyspace to write it.
  writtenBy?: string
  writtenAt?: string
  // Every change up to this moment is in the text. '-infinity' while it covers nothing.
  coversAt: string
  // Whyspace is writing a new version until then.
  writingUntil?: string
}

export type Clash = {
  id: string
  project: string
  // The decision that clashes, and the earlier one it goes against.
  decision: string
  clashesWith: string
  // Why the two clash, in one sentence.
  note: string
  // The short question choosing one of the two answers (Keller, Dec 9). Clashes found before have none.
  question?: string
  open: boolean
  answer?: 'took_theirs' | 'kept_mine' | 'settled_together'
  // The reason its person gave for keeping theirs.
  answerNote?: string
  // When it was raised.
  at: string
  // Whyspace's check found it. Otherwise a member raised it by hand.
  byWhyspace: boolean
  // Who raised it: the person whose decision Whyspace checked as they saved it, or the member who raised it.
  raisedBy?: string
  // An AI tool is still asking its person what to do. Only that person sees a held clash.
  held: boolean
  // Its person asked the other why.
  asked: boolean
  // You've seen its card, and you're done with it ("Got it", or you talked it over).
  seen: boolean
  done: boolean
}

// What a person's Duet did for them. answered: told a teammate, from a decision. precedent: applied an
// earlier decision while the person worked. asked: a teammate asked and no decision covered it, so the
// question waits for the person.
export type Sure = 'sure' | 'fairly' | 'unsure'
export type DuetLine = {
  id: string
  // Whose Duet.
  owner: string
  kind: 'answered' | 'precedent' | 'asked'
  // The teammate it spoke with (asked, answered) or the person themselves (precedent).
  who: string
  // What it said, applied or was asked, as a clause after "told Kelly" / "took" / "asked your Duet".
  text: string
  // A question in the teammate's own words.
  message?: string
  // The decision it answered from or applied; for a question, the decision that would answer it.
  decision?: string
  project: string
  when: string
  at: string
  day: 'today' | 'yesterday' | 'earlier'
  // Where it was said, when not in Whyspace: "Slack · DM".
  where?: string
  // The thread an answer saved as a decision goes to.
  part?: string
  // Someone else's decision the question touches.
  touches?: string
  // The decision an answer is saved as, when the answer's own words don't read as one.
  save?: string
  sure?: Sure
  // Your own answer to a question, and the decision it was saved as.
  answer?: string
  saved?: string
  // A reply your Duet drafted for you to send (Draft for me), and the decision it drafted from.
  // Only you see it, until you send it as your own answer.
  draft?: string
  draftFrom?: string
}

export type SavedViewRow = WorkspaceRows['savedViews'][number]
export type MemberSettings = WorkspaceRows['settings'][number]

// A strand color per thread. Muted, and only ever shown on a small icon, dot or line.
export const THREAD_COLORS = [
  { name: 'Orange', value: '#dea052' },
  { name: 'Blue', value: '#4a8fd6' },
  { name: 'Yellow', value: '#dcae3c' },
  { name: 'Green', value: '#5fab78' },
  { name: 'Purple', value: '#9a7fd1' },
  { name: 'Pink', value: '#d6739c' },
  { name: 'Teal', value: '#47acb0' },
  { name: 'Gray', value: '#8f8f8f' }
] as const

const threadHex = (name: string): string =>
  THREAD_COLORS.find((c) => c.name.toLowerCase() === name)?.value ?? THREAD_COLORS[7].value

// The AI tools a member can connect, and the ones knots suggest.
export const AI_TOOLS = [
  { id: 'claude', name: 'Claude', desc: 'Desktop app and Claude Code', connected: false },
  { id: 'cursor', name: 'Cursor', desc: 'Editor sessions and chat', connected: false },
  { id: 'chatgpt', name: 'ChatGPT', desc: 'Desktop app', connected: false },
  { id: 'figma', name: 'Figma', desc: 'Comments and Dev Mode', connected: false }
]

// Project settings pages, opened from the project's ⋯ in the sidebar.
export const SETTINGS_TABS = [
  ['general', 'General'],
  ['people', 'People']
] as const

// ---- The data -------------------------------------------------------------------

const NO_WORKSPACE: Workspace = {
  id: '',
  name: '',
  ownerId: '',
  limited: false,
  aiOn: true,
  credits: null,
  answersOn: true,
  recordOn: true
}
// Every workspace you're in, in the order you joined them, and the one the app is showing.
// With no workspace yet (a new account, or after leaving your only one) WORKSPACE.id is empty.
export let WORKSPACES: Workspace[] = []
export let WORKSPACE: Workspace = NO_WORKSPACE
// Everyone who is or was in the workspace, so the names on old decisions stay. MEMBERS is who's
// in it now.
export const PEOPLE: Record<string, Person> = {}
// Everyone in the workspace now that you can see: its members and the people with limited access
// (PEOPLE[id].limited). With limited access yourself, that's the members, the people in your
// projects and the people you're in a chat with. They're who you can chat with.
export let MEMBERS: string[] = []
export let ME: Person = { id: '', name: '', email: '', role: '' }
// The email you sign in with. A new account has it before it has a profile.
export let ACCOUNT_EMAIL = ''
// The address you asked to change it to, until you open the link we sent there.
export let NEW_EMAIL = ''
// The invites people in the workspace sent that are still waiting.
export let INVITES: Invite[] = []
// The invites sent to your email, for workspaces you're not in yet.
export let MY_INVITES: MyInvite[] = []
export let PROJECTS: Project[] = []
// The projects you're in. The access rules only return those, so it's the same list.
export let MY_PROJECTS: Project[] = []
export let THREADS: Record<string, Thread[]> = {}
export let HIDDEN_THREADS: Set<string> = new Set()
export let DECISIONS: Decision[] = []
// Every version of each decision, newest first, by decision.
export let DECISION_VERSIONS: Record<string, DecisionVersion[]> = {}
export let CLASHES: Clash[] = []
// "Update Ana's decision?": a decision of yours that may take the place of a teammate's, still to answer.
// Only whoever made the new decision loads these (the database holds them for them).
export type UpdateAsk = {
  id: string
  project: string
  // Your new decision, and the teammate's it may take the place of.
  decision: string
  of: string
  // What changes, in one sentence.
  note: string
  at: string
}
export let UPDATE_ASKS: UpdateAsk[] = []
// "Add this exception to your rule?": a decision of yours that makes an exception to a rule of yours,
// still to answer. Only whoever made the exception loads these.
export type ExceptionAsk = {
  id: string
  project: string
  // Your exception, and the rule it makes one to.
  decision: string
  rule: string
  // The rule with the exception written in: what Add it saves as the rule's next version.
  together: string
  // How the two meet, in one sentence.
  note: string
  at: string
}
export let EXCEPTION_ASKS: ExceptionAsk[] = []
// "Builds on" links: [followed, follower].
export let LINKS: [string, string][] = []
export let TASKS: Task[] = []
export let INBOX: InboxItem[] = []
export let SESSIONS: Session[] = []
// The artifacts every list shows. ALL_ARTIFACTS has the archived ones too, for the Archived view and their overlay.
export let ARTIFACTS: Artifact[] = []
let ALL_ARTIFACTS: Artifact[] = []
// Where each artifact lives: a link, or `file`, the path of an upload in the artifact-files store.
export let ARTIFACT_SOURCE: Record<
  string,
  { source: ArtifactSource; where: string; url?: string; file?: string }
> = {}
export let ACTIVITY: Activity[] = []
// When you last worked in each of your projects, in the app or through an AI tool, as a time in ms, by project
// (Keller, Dec 5). Active projects reads it (app/active-model.ts).
export let WORKED_AT: Record<string, number> = {}
// The AI tool that last worked there, by project, or nothing when it was you in the app (project_work.tool). Active
// projects shows it working now (app/board-card.tsx).
export let WORKED_TOOL: Record<string, string | undefined> = {}
export let TIMELINE: Record<
  string,
  { name: string; date: string; dueOn: string; done: boolean }[]
> = {}
// One line per thread, per project, and per project for your week, written by Whyspace.
export let PART_SUMMARY: Record<string, string> = {}
export let PROJECT_DECISION_SUMMARY: Record<string, string> = {}
export let WEEK_SUMMARY: Record<string, string> = {}
// Context docs by contextKey, and the newest change each one is written from (app/context-docs.ts).
export let CONTEXT_DOCS: Record<string, ContextDoc> = {}
export let CONTEXT_NEWEST: Record<string, string> = {}
export let SKIPPED: WorkspaceRows['skipped'] = []
export let SAVED_VIEWS: SavedViewRow[] = []
export let SETTINGS: MemberSettings | null = null
export let TOOL_CHATS: WorkspaceRows['toolChats'] = []
export let DUET_LOG: DuetLine[] = []
// Every decision, archived ones included, for "what it replaced", clash lookups and the Archived view.
let ALL_DECISIONS: Decision[] = []
let REACH: Record<string, { artifact: string; task?: string; outOfDate?: string }[]> = {}
// Which workspace each of your projects is in, across all your workspaces.
let PROJECT_WORKSPACE: Record<string, string> = {}

// ---- Loading --------------------------------------------------------------------

let version = 0
let loaded = false
// Loads are numbered as they start, and LOADED is the number of the load the lists came from.
// A load that comes back after a later one is dropped, so the lists never go back in time, and
// a change shown before it was saved (lib/saved-views.ts) can tell when the lists hold it.
let loads = 0
export let LOADED = 0
export const loadsStarted = (): number => loads
const listeners = new Set<() => void>()

export const subscribeData = (l: () => void): (() => void) => {
  listeners.add(l)
  return () => listeners.delete(l)
}
export const getDataVersion = (): number => version
export const isLoaded = (): boolean => loaded

export function useDataVersion(): number {
  return useSyncExternalStore(subscribeData, getDataVersion)
}

const bump = (): void => {
  version += 1
  listeners.forEach((l) => l())
}

/** Draws again what reads the lists, with nothing new loaded: for what changes with time or on this computer. */
export const redrawData = bump

/** You're working in a project now: shows it at once, before the database has it (app/work-here.ts). */
export function workedHere(projectId: string, at = Date.now()): void {
  if ((WORKED_AT[projectId] ?? 0) >= at) return
  WORKED_AT[projectId] = at
  WORKED_TOOL[projectId] = undefined
  bump()
}

// Who's on what as the database sent it. An AI tool's row shows until its live_until: the connector moves it on
// each time the tool works there (Keller, Dec 7). One that has ended reads as idle, so every list that shows only
// active work leaves it out. Rows with no live_until, like the seed's examples, never end.
let ACTIVITY_ROWS: WorkspaceRows['activity'] = []

// Newest first, so a person working in two places shows where they worked last first.
function activityOf(rows: WorkspaceRows['activity'], now: Date): Activity[] {
  const newest = [...rows].sort((x, y) => Date.parse(y.updated_at) - Date.parse(x.updated_at))
  return newest.map((a) => ({
    project: a.project_id,
    who: a.profile_id,
    tool: a.tool ?? undefined,
    aiDoing: a.tool_doing ?? undefined,
    doing: a.doing,
    part: a.thread_id ?? '',
    since: sinceLabel(a.started_at, now),
    state:
      a.state === 'active' && (!a.live_until || Date.parse(a.live_until) > now.getTime())
        ? 'active'
        : 'idle',
    artifact: a.artifact_id ?? undefined
  }))
}

const showingKey = (list: Activity[]): string =>
  JSON.stringify(
    list
      .filter((a) => a.state === 'active')
      .map((a) => [a.project, a.who, a.part, a.tool, a.doing, a.artifact])
  )

/** Reads when you last worked in each project again, and who's on what, without loading the rest: your AI tools
 * and your teammates' work while the app sits open, and the nav and Who's on what show it (app/work-here.ts). An
 * AI tool's work that has ended leaves Who's on what here too. */
export async function refreshWork(): Promise<void> {
  const [rows, activity] = await Promise.all([loadWork(), loadActivity()])
  if (activity) ACTIVITY_ROWS = activity
  const before = showingKey(ACTIVITY)
  ACTIVITY = activityOf(ACTIVITY_ROWS, new Date())
  let moved = showingKey(ACTIVITY) !== before
  for (const w of rows) {
    const at = new Date(w.last_at).getTime()
    if (at > (WORKED_AT[w.project_id] ?? 0)) {
      WORKED_AT[w.project_id] = at
      WORKED_TOOL[w.project_id] = w.tool ?? undefined
      moved = true
    }
  }
  if (moved) bump()
}

// The names a row's source can say. Anything else reads as a link, and either way its address has the last word
// (sourceOfRow), so older rows show their tool with nothing to migrate.
const SOURCE_NAMES: ArtifactSource[] = [
  'Figma',
  'Google Docs',
  'Google Sheets',
  'Google Slides',
  'Google Drive',
  'GitHub',
  'Notion',
  'Miro',
  'Canva',
  'Loom',
  'Vercel',
  'Runway',
  'Claude',
  'ChatGPT',
  'Gemini',
  'Grok Build',
  'Grok',
  'Perplexity',
  'Markdown',
  'Word',
  'PDF',
  'Link',
  'Whyspace'
]
const KIND_OF: Record<string, ArtifactKind> = {
  prototype: 'Prototype',
  design: 'Figma',
  repo: 'Repo',
  doc: 'Doc',
  ai_output: 'AI output',
  sheet: 'Sheet',
  video: 'Video'
}
// And back, for saving.
export const KIND_ROW: Record<ArtifactKind, ArtifactKindRow> = {
  Prototype: 'prototype',
  Figma: 'design',
  Repo: 'repo',
  Doc: 'doc',
  'AI output': 'ai_output',
  Sheet: 'sheet',
  Video: 'video'
}
const STATUS_OF_KNOT = { open: 'todo', in_progress: 'prog', tied: 'done' } as const
const PRIORITY_OF = {
  urgent: 'urgent',
  high: 'high',
  medium: 'med',
  low: 'low',
  none: 'none'
} as const
const EVIDENCE_OF: Record<string, Evidence['kind']> = {
  chat: 'chat',
  meeting: 'meeting',
  doc: 'doc',
  research: 'research',
  test: 'test',
  clip: 'clip',
  feedback: 'feedback'
}

const group = <T, K extends string>(rows: T[], key: (r: T) => K | null): Record<K, T[]> => {
  const out = {} as Record<K, T[]>
  for (const r of rows) {
    const k = key(r)
    if (k === null) continue
    ;(out[k] ??= []).push(r)
  }
  return out
}

// ---- Which workspace you're in --------------------------------------------------

// The workspace you were last in, remembered on this device.
const REMEMBERED = 'whyspace.workspace'
const remembered = (): string | null => {
  try {
    return localStorage.getItem(REMEMBERED)
  } catch {
    return null
  }
}
let chosen: string | null = null
// The next load opens in this workspace, if you're in it: the one you just created or joined.
export function chooseWorkspace(id: string): void {
  chosen = id
  try {
    localStorage.setItem(REMEMBERED, id)
  } catch {
    // Without storage the choice holds until the app closes.
  }
}
// The workspace you last picked, created or joined yourself.
export const chosenWorkspace = (): string | null => chosen

// What you're taking yourself out of: a workspace you leave or delete, or a project you leave.
// When it goes, that isn't news to you (lib/use-workspace-news.ts). An empty id takes it back,
// when leaving didn't work.
let leaving = ''
export function leavingOnPurpose(id: string): void {
  leaving = id
}
// Whether what's gone is what you took yourself out of. Answers yes once.
export function leftOnPurpose(id: string): boolean {
  if (leaving !== id) return false
  leaving = ''
  return true
}

// The project you just made. You're in it without anyone adding you, so that isn't news either.
let made = ''
export function madeProject(id: string): void {
  made = id
}
export const madeMyself = (id: string): boolean => made === id

// Everything loaded is something you may see, in every workspace you're in. The app shows one
// workspace at a time, so this keeps the rows of that one and leaves the rest out.
function rowsIn(all: WorkspaceRows, workspaceId: string, meId: string | undefined): WorkspaceRows {
  const among = <T>(ids: T[]): ((id: T | null | undefined) => boolean) => {
    const set = new Set(ids)
    return (id) => id != null && set.has(id)
  }
  const projects = all.projects.filter((p) => p.workspace_id === workspaceId)
  const inProject = among(projects.map((p) => p.id))
  const threads = all.threads.filter((t) => inProject(t.project_id))
  const isThread = among(threads.map((t) => t.id))
  const decisions = all.decisions.filter((d) => inProject(d.project_id))
  const isDecision = among(decisions.map((d) => d.id))
  const knots = all.knots.filter((k) => inProject(k.project_id))
  const isKnot = among(knots.map((k) => k.id))
  const meetings = all.meetings.filter((m) => inProject(m.project_id))
  const isMeeting = among(meetings.map((m) => m.id))
  const notices = all.notices.filter((n) => inProject(n.project_id))
  const isNotice = among(notices.map((n) => n.id))
  const duetActions = all.duetActions.filter((a) => inProject(a.project_id))
  const isDuetAction = among(duetActions.map((a) => a.id))
  const workspaceMembers = all.workspaceMembers.filter((m) => m.workspace_id === workspaceId)
  const wasHere = among(workspaceMembers.map((m) => m.profile_id))
  const hasDecision = among(decisions.map((d) => d.tool_chat_id))
  return {
    aiCredits: all.aiCredits,
    workspaces: all.workspaces,
    workspaceMembers,
    // Invites to you are for other workspaces, so they're the same in every one.
    myInvites: all.myInvites,
    invites: all.invites.filter((i) => i.workspace_id === workspaceId),
    profiles: all.profiles.filter((p) => wasHere(p.id) || p.id === meId),
    projects,
    members: all.members.filter((m) => inProject(m.project_id)),
    threads,
    hiddenThreads: all.hiddenThreads.filter((h) => isThread(h.thread_id)),
    decisions,
    decisionVersions: all.decisionVersions.filter((x) => isDecision(x.decision_id)),
    sources: all.sources.filter((x) => isDecision(x.decision_id)),
    options: all.options.filter((x) => isDecision(x.decision_id)),
    replies: all.replies.filter((x) => isDecision(x.decision_id)),
    links: all.links.filter((x) => isDecision(x.decision_id)),
    deciders: all.deciders.filter((x) => isDecision(x.decision_id)),
    reach: all.reach.filter((x) => isDecision(x.decision_id)),
    clashes: all.clashes.filter((c) => inProject(c.project_id)),
    clashViews: all.clashViews,
    knots,
    knotAssignees: all.knotAssignees.filter((x) => isKnot(x.knot_id)),
    knotComments: all.knotComments.filter((x) => isKnot(x.knot_id)),
    knotLinks: all.knotLinks.filter((x) => isKnot(x.knot_id)),
    artifacts: all.artifacts.filter((a) => inProject(a.project_id)),
    artifactVersions: all.artifactVersions.filter((v) => inProject(v.project_id)),
    artifactSources: all.artifactSources.filter((l) => inProject(l.project_id)),
    meetings,
    attendees: all.attendees.filter((x) => isMeeting(x.meeting_id)),
    milestones: all.milestones.filter((m) => inProject(m.project_id)),
    notices,
    noticeArtifacts: all.noticeArtifacts.filter((x) => isNotice(x.notice_id)),
    skipped: all.skipped.filter(
      (x) =>
        isDecision(x.decision_id) ||
        isKnot(x.knot_id) ||
        isNotice(x.notice_id) ||
        isDuetAction(x.duet_action_id)
    ),
    activity: all.activity.filter((a) => inProject(a.project_id)),
    work: all.work.filter((w) => inProject(w.project_id)),
    summaries: all.summaries.filter((x) => inProject(x.project_id)),
    contextDocs: all.contextDocs.filter((x) => inProject(x.project_id)),
    // Your knots across projects (no project) are one set of views, the same in every workspace.
    savedViews: all.savedViews.filter((v) => v.project_id === null || inProject(v.project_id)),
    // Your own settings are yours everywhere.
    settings: all.settings,
    toolChats: all.toolChats.filter((c) => hasDecision(c.id)),
    duetActions
  }
}

// What the last load brought back, kept so switching workspaces doesn't wait on the network.
type Loaded = {
  rows: WorkspaceRows
  userId: string | undefined
  email: string
  newEmail: string
  photos: Record<string, string>
}
let last: Loaded | null = null

// Loads (or reloads) everything for the signed-in person.
export async function loadWorkspace(): Promise<void> {
  const turn = ++loads
  startDemoOnOpen()
  await demoSettled()
  const [rows, { data: auth }] = await Promise.all([loadWorkspaceRows(), supabase.auth.getUser()])

  const photos = await signedLinks(
    'avatars',
    rows.profiles.flatMap((p) => (p.avatar_path ? [p.avatar_path] : []))
  ).catch(() => ({}) as Record<string, string>)
  // A load that started later is already in the lists, and its rows are newer than these.
  if (turn < LOADED) return

  last = {
    rows,
    userId: auth.user?.id,
    email: auth.user?.email ?? '',
    newEmail: auth.user?.new_email ?? '',
    photos
  }
  shape(withPreviews(last))
  LOADED = turn
  loaded = true
  bump()
}

// Shows another of your workspaces, from what's already loaded.
export function switchWorkspace(id: string): void {
  if (!last || id === WORKSPACE.id || !WORKSPACES.some((w) => w.id === id)) return
  chooseWorkspace(id)
  shape(withPreviews(last))
  bump()
}

// The overlay's window (screens/overlay-window.tsx) shows the workspace Whyspace's window shows: switching
// there switches it too. One it hasn't loaded yet shows with its next load.
export function followWorkspace(): () => void {
  const follow = (e: StorageEvent): void => {
    if (e.key === REMEMBERED && e.newValue) switchWorkspace(e.newValue)
  }
  window.addEventListener('storage', follow)
  return () => window.removeEventListener('storage', follow)
}

// ---- Changes shown before they're saved (Keller, Nov 21: optimistic UX) ----------------------
//
// A quick action (pin, rename, archive, an icon, a thread's place) shows at once: its preview edits the loaded rows
// and the screens draw from them straight away. Then it saves and everything loads again. A preview stays on top of
// every load until its own save is back, so a load that lands while another change is still saving never undoes
// it. If the save fails, the preview comes off and the screens go back to what the database holds: the access
// rules still decide, and a preview is only a preview.
export type Preview = (rows: WorkspaceRows) => WorkspaceRows
const previews = new Map<number, Preview>()
let previewCount = 0
const withPreviews = (loaded: Loaded): Loaded =>
  previews.size
    ? { ...loaded, rows: [...previews.values()].reduce((rows, p) => p(rows), loaded.rows) }
    : loaded
function reshape(): void {
  if (!last) return
  shape(withPreviews(last))
  bump()
}

// A preview that edits one list of rows: `edit(rows.projects)` and so on.
export const previewRows =
  <K extends keyof WorkspaceRows>(
    key: K,
    edit: (rows: WorkspaceRows[K]) => WorkspaceRows[K]
  ): Preview =>
  (rows) => ({ ...rows, [key]: edit(rows[key]) })

type CreditRow = NonNullable<WorkspaceRows['aiCredits']>[number]
const PLANS: Credits['plan'][] = ['free', 'pro', 'pilot']
const ROOMS: Credits['state'][] = ['fine', 'low', 'out', 'stopped']
const creditsOf = (c: CreditRow): Credits => ({
  plan: PLANS.find((p) => p === c.plan) ?? 'free',
  allowance: c.allowance === null ? null : Number(c.allowance),
  used: Number(c.used),
  resetsOn: c.resets_on,
  state: ROOMS.find((r) => r === c.state) ?? 'fine'
})

// Reads this month's AI credits again without loading everything, after your Bobbin answers, so the
// line under its box and Settings › Plan keep up.
export async function refreshCredits(): Promise<void> {
  const fresh = await loadAiCredits()
  if (!fresh || !last) return
  last = { ...last, rows: { ...last.rows, aiCredits: fresh } }
  reshape()
}

// Fills the lists for the workspace you're in.
function shape({ rows: all, userId, email, newEmail, photos }: Loaded): void {
  const now = new Date()
  const me = all.profiles.find((p) => p.user_id === userId)
  ACCOUNT_EMAIL = email
  NEW_EMAIL = newEmail

  // Your workspaces, in the order you joined them.
  const joined = new Map(
    all.workspaceMembers.filter((m) => m.profile_id === me?.id).map((m) => [m.workspace_id, m])
  )
  const credits = new Map((all.aiCredits ?? []).map((c) => [c.workspace_id, creditsOf(c)]))
  WORKSPACES = all.workspaces
    .map((w) => {
      const c = credits.get(w.id) ?? null
      return {
        id: w.id,
        name: w.name,
        ownerId: w.owner_id ?? '',
        limited: joined.get(w.id)?.limited ?? false,
        aiOn: w.ai_on,
        credits: c,
        answersOn: w.ai_on && c?.state !== 'out' && c?.state !== 'stopped',
        recordOn: w.ai_on && c?.state !== 'stopped'
      }
    })
    .sort((a, b) =>
      (joined.get(a.id)?.joined_at ?? '').localeCompare(joined.get(b.id)?.joined_at ?? '')
    )
  // The demo account's story waits until the demo has made a workspace of its own beside it (lib/demo.ts).
  if (isDemo(email) && WORKSPACES.length === 1 && WORKSPACES[0].ownerId === me?.id) WORKSPACES = []
  // The one to show: the workspace an email's link is about, then the one just chosen or last
  // open on this device, then the first you joined.
  const isMine = (id: string | null): id is string => !!id && WORKSPACES.some((w) => w.id === id)
  if (isMine(OPENED.workspace)) chooseWorkspace(OPENED.workspace)
  OPENED.workspace = null
  const wanted = isMine(chosen) ? chosen : remembered()
  WORKSPACE = WORKSPACES.find((w) => w.id === wanted) ?? WORKSPACES[0] ?? NO_WORKSPACE
  PROJECT_WORKSPACE = Object.fromEntries(all.projects.map((p) => [p.id, p.workspace_id]))
  MY_INVITES = all.myInvites

  const rows = rowsIn(all, WORKSPACE.id, me?.id)
  const name = (id: string | null | undefined): string =>
    (id && rows.profiles.find((p) => p.id === id)?.name) || ''
  const first = (id: string | null | undefined): string => name(id).split(' ')[0]
  // "Keller and Jordan": a decision's author and whoever decided it with them.
  const together = (ids: string[]): string => {
    const all = [...new Set(ids)].map(first).filter(Boolean)
    return all.length > 1
      ? `${all.slice(0, -1).join(', ')} and ${all[all.length - 1]}`
      : (all[0] ?? '')
  }

  // People
  const limited = new Set(rows.workspaceMembers.filter((m) => m.limited).map((m) => m.profile_id))
  const left = new Set(rows.workspaceMembers.filter((m) => m.left_at).map((m) => m.profile_id))
  for (const k of Object.keys(PEOPLE)) delete PEOPLE[k]
  for (const p of rows.profiles) {
    PEOPLE[p.id] = {
      id: p.id,
      name: p.name,
      email: p.email,
      role: p.title ?? '',
      photo: p.avatar_path ? photos[p.avatar_path] : undefined,
      signedIn: !!p.user_id,
      limited: limited.has(p.id),
      left: left.has(p.id) && p.id !== me?.id
    }
  }
  ME = me ? PEOPLE[me.id] : { id: '', name: '', email: '', role: '' }
  MEMBERS = rows.workspaceMembers.filter((m) => !m.left_at).map((m) => m.profile_id)
  // An invite has nothing left to do once a teammate added them another way, so it isn't
  // waiting anymore.
  const memberWith = new Map(
    MEMBERS.flatMap((id) => (PEOPLE[id] ? [[PEOPLE[id].email.toLowerCase(), id] as const] : []))
  )
  const isIn = (project: string, person: string): boolean =>
    rows.members.some((m) => m.project_id === project && m.profile_id === person)
  INVITES = rows.invites
    .filter((i) => {
      const member = memberWith.get(i.email.toLowerCase())
      return !member || (!!i.project_id && !isIn(i.project_id, member))
    })
    .map((i) => ({
      id: i.id,
      email: i.email,
      project: i.project_id ?? undefined,
      by: i.invited_by ?? '',
      at: i.created_at,
      expires: i.expires_at
    }))

  // What changed last in each project, for "updated 25 min ago".
  const latest: Record<string, string> = {}
  const touch = (project: string, at: string | null): void => {
    if (at && (!latest[project] || at > latest[project])) latest[project] = at
  }
  for (const d of rows.decisions) touch(d.project_id, d.updated_at)
  for (const k of rows.knots) touch(k.project_id, k.updated_at)
  for (const a of rows.artifacts) touch(a.project_id, a.updated_at)

  // Projects
  const membersOf = group(rows.members, (m) => m.project_id)
  PROJECTS = rows.projects.map((p) => {
    const mine = membersOf[p.id]?.find((m) => m.profile_id === ME.id)
    return {
      id: p.id,
      name: p.name,
      brief: p.brief ?? '',
      members: (membersOf[p.id] ?? []).map((m) => m.profile_id),
      updated: agoLabel(latest[p.id] ?? p.created_at, now),
      icon: p.icon,
      color: p.color,
      pinned: mine?.pinned ?? true,
      pinPosition: mine?.pin_position ?? undefined,
      archived: !!p.archived_at,
      archivedAt: p.archived_at ?? undefined,
      archivedBy: p.archived_by ?? undefined,
      archivedTool: p.archived_tool ?? undefined,
      lastSeenAt: mine?.last_seen_at ?? undefined,
      createdAt: p.created_at,
      createdBy: p.created_by ?? undefined
    }
  })
  MY_PROJECTS = PROJECTS.filter((p) => !p.archived)

  // Threads
  THREADS = {}
  for (const t of rows.threads) {
    ;(THREADS[t.project_id] ??= []).push({
      id: t.id,
      name: t.name,
      part: t.id,
      color: threadHex(t.color),
      colorName: t.color,
      icon: t.icon,
      archived: !!t.archived_at,
      intent: t.intent ?? undefined,
      position: t.position
    })
  }
  HIDDEN_THREADS = new Set(rows.hiddenThreads.map((h) => h.thread_id))

  // Decisions
  const sourcesOf = group(rows.sources, (s) => s.decision_id)
  const optionsOf = group(rows.options, (o) => o.decision_id)
  const repliesOf = group(rows.replies, (r) => r.decision_id)
  const decidersOf = group(rows.deciders, (d) => d.decision_id)
  // A row in clashes is a clash, or a question Whyspace asks about two decisions: whether one takes
  // a teammate's place (update), or adds an exception to a rule of the same person's (exception).
  const openOf = (kind: string) =>
    new Map(
      rows.clashes
        .filter((c) => c.state === 'open' && (c.kind ?? 'clash') === kind)
        .map((c) => [c.decision_id, c])
    )
  const openClash = openOf('clash')
  const openUpdate = openOf('update')
  // One without the rule written with the exception in can't be added, so it isn't asked.
  const openException = new Map([...openOf('exception')].filter(([, c]) => !!c.together))
  const titleOf = new Map(rows.decisions.map((d) => [d.id, d.title]))
  ALL_DECISIONS = rows.decisions.map((d) => {
    const sources = sourcesOf[d.id] ?? []
    const clash = openClash.get(d.id)
    const update = openUpdate.get(d.id)
    const exception = openException.get(d.id)
    const deciders = (decidersOf[d.id] ?? []).map((x) => x.profile_id)
    const status: Status = d.state === 'open' ? 'open' : 'decided'
    return {
      id: d.id,
      project: d.project_id,
      title: d.title,
      part: d.thread_id ?? '',
      status,
      owner: d.author_id,
      by: together([d.author_id, ...deciders]) || undefined,
      tool: d.logged_by_tool ?? sources.find((s) => s.tool)?.tool ?? undefined,
      loggedByTool: d.logged_by_tool ?? undefined,
      chat: d.tool_chat_id ?? undefined,
      when: dayLabel(d.decided_at, now),
      at: d.decided_at,
      loggedAt: d.created_at,
      why: d.why ?? undefined,
      was: d.replaces_id ? titleOf.get(d.replaces_id) : undefined,
      snippet: sources.find((s) => s.kind === 'chat' && s.quote)?.quote ?? undefined,
      due: d.decide_by ? dueLabel(d.decide_by) : undefined,
      dueOn: d.decide_by ?? undefined,
      evidence: sources.map((s) => ({
        kind: EVIDENCE_OF[s.kind] ?? 'doc',
        label: s.label,
        detail: s.quote ? (s.kind === 'chat' ? `“${s.quote}”` : s.quote) : (s.tool ?? undefined),
        artifact: s.artifact_id ?? undefined,
        url: s.url ?? undefined
      })),
      options: (optionsOf[d.id] ?? []).map((o) => ({ title: o.title, why: o.why_not ?? '' })),
      replaces: d.replaces_id ?? undefined,
      clashes: clash?.clashes_with_id,
      clashId: clash?.id,
      updates: update?.clashes_with_id,
      updateId: update?.id,
      exceptionTo: exception?.clashes_with_id,
      exceptionId: exception?.id,
      foldedInto: d.folded_into ?? undefined,
      replies: (repliesOf[d.id] ?? []).map((r) => ({
        who: r.author_id,
        text: r.body,
        when: dayLabel(r.created_at, now),
        at: r.created_at
      })),
      decidedBy: d.confirmed_by ?? undefined,
      decidedAt: d.confirmed_at ?? undefined,
      deciders,
      version: d.version,
      archivedAt: d.withdrawn_at ?? undefined,
      archivedBy: d.withdrawn_by ?? undefined
    }
  })
  DECISIONS = ALL_DECISIONS.filter((d) => !d.archivedAt)
  DECISION_VERSIONS = {}
  for (const v of rows.decisionVersions) {
    ;(DECISION_VERSIONS[v.decision_id] ??= []).push({
      number: v.number,
      title: v.title,
      why: v.why ?? undefined,
      open: v.state === 'open',
      kind: v.kind as DecisionVersion['kind'],
      restoredFrom: v.restored_from ?? undefined,
      foldedFrom: v.folded_from ?? undefined,
      wasGuess: v.was_guess,
      by: v.saved_by ?? undefined,
      tool: v.tool ?? undefined,
      at: v.saved_at
    })
  }
  const viewOf = new Map(rows.clashViews.map((v) => [v.clash_id, v]))
  UPDATE_ASKS = [...openUpdate.values()].map((c) => ({
    id: c.id,
    project: c.project_id,
    decision: c.decision_id,
    of: c.clashes_with_id,
    note: c.note,
    at: c.created_at
  }))
  EXCEPTION_ASKS = [...openException.values()].map((c) => ({
    id: c.id,
    project: c.project_id,
    decision: c.decision_id,
    rule: c.clashes_with_id,
    together: c.together ?? '',
    note: c.note,
    at: c.created_at
  }))
  // A clash is two decisions that disagree. The questions whether one takes another's place, or adds
  // an exception to a rule, aren't.
  CLASHES = rows.clashes
    .filter((c) => (c.kind ?? 'clash') === 'clash')
    .map((c) => ({
      id: c.id,
      project: c.project_id,
      decision: c.decision_id,
      clashesWith: c.clashes_with_id,
      note: c.note,
      question: c.question ?? undefined,
      open: c.state === 'open',
      answer: c.answer ?? undefined,
      answerNote: c.answer_note ?? undefined,
      at: c.created_at,
      byWhyspace: c.by_whyspace,
      raisedBy: c.raised_by ?? undefined,
      held: c.held,
      asked: !!c.asked_at,
      seen: viewOf.has(c.id),
      done: !!viewOf.get(c.id)?.done_at
    }))
  LINKS = rows.links.map((l) => [l.follows_id, l.decision_id])

  // Knots
  const assigneesOf = group(rows.knotAssignees, (a) => a.knot_id)
  const commentsOf = group(rows.knotComments, (c) => c.knot_id)
  const linksOf = group(rows.knotLinks, (l) => l.knot_id)
  TASKS = rows.knots.map((k) => {
    const owner = k.assignee_id ?? ''
    const links = linksOf[k.id] ?? []
    const pick = (key: 'meeting_id' | 'decision_id' | 'artifact_id'): string[] =>
      links.flatMap((l) => (l[key] ? [l[key] as string] : []))
    return {
      id: k.id,
      title: k.title,
      project: k.project_id,
      part: k.thread_id ?? '',
      owner,
      assignees: (assigneesOf[k.id] ?? []).map((a) => a.profile_id).filter((id) => id !== owner),
      due: k.due_on ? dueLabel(k.due_on) : '',
      dueOn: k.due_on ?? undefined,
      status: STATUS_OF_KNOT[k.state],
      priority: PRIORITY_OF[k.priority],
      decision: k.decision_id ?? undefined,
      description: k.description ?? undefined,
      comments: (commentsOf[k.id] ?? []).map((c) => ({
        who: c.author_id,
        text: c.body,
        when: dayLabel(c.created_at, now)
      })),
      related: {
        meetings: pick('meeting_id'),
        decisions: pick('decision_id'),
        artifacts: pick('artifact_id')
      },
      prompt: k.prompt ?? undefined,
      tool: k.tool ?? undefined,
      isUpdate: k.is_update,
      createdBy: k.created_by,
      createdAt: k.created_at,
      tiedAt: k.tied_at ?? undefined
    }
  })

  // Artifacts
  const reachOfArtifact = group(rows.reach, (r) => r.artifact_id)
  const versionsOf = group(rows.artifactVersions, (v) => v.artifact_id)
  const builtFromOf = group(rows.artifactSources, (l) => l.artifact_id)
  ALL_ARTIFACTS = rows.artifacts.map((a) => {
    // Newest first, as they load.
    const versions = (versionsOf[a.id] ?? []).map((v): DocVersion => ({
      id: v.id,
      number: v.number,
      at: v.created_at,
      by: v.saved_by ?? undefined,
      tool: v.tool ?? undefined,
      note: v.note ?? undefined
    }))
    return {
      id: a.id,
      project: a.project_id,
      part: a.thread_id ?? '',
      name: a.name,
      kind: KIND_OF[a.kind] ?? 'Doc',
      owner: a.owner_id ?? a.added_by ?? '',
      updated: dayLabel(a.updated_at, now),
      decisions: new Set((reachOfArtifact[a.id] ?? []).map((r) => r.decision_id)).size,
      meta: a.summary ?? '',
      text: a.body ?? undefined,
      versions: versions.length ? versions : undefined,
      // A doc kept here is on its newest saved version.
      version: versions.length ? `v${versions[0].number}` : (a.version ?? undefined),
      at: a.updated_at,
      added: a.created_at,
      builtFrom: builtFromOf[a.id]?.map((l) => l.source_id),
      archivedAt: a.archived_at ?? undefined,
      archivedBy: a.archived_by ?? undefined
    }
  })
  ARTIFACTS = ALL_ARTIFACTS.filter((a) => !a.archivedAt)
  ARTIFACT_SOURCE = Object.fromEntries(
    rows.artifacts.map((a) => [
      a.id,
      {
        source: sourceOfRow({
          source: SOURCE_NAMES.includes(a.source as ArtifactSource)
            ? (a.source as ArtifactSource)
            : 'Link',
          url: a.url,
          location: a.location,
          file: a.file_path,
          name: a.name,
          kind: KIND_OF[a.kind] ?? 'Doc'
        }),
        where: a.location ?? '',
        url: a.url ?? undefined,
        file: a.file_path ?? undefined
      }
    ])
  )
  REACH = {}
  for (const r of rows.reach) {
    ;(REACH[r.decision_id] ??= []).push({
      artifact: r.artifact_id,
      task: r.knot_id ?? undefined,
      outOfDate: r.out_of_date ?? undefined
    })
  }

  // Meetings
  const attendeesOf = group(rows.attendees, (a) => a.meeting_id)
  SESSIONS = rows.meetings.map((m) => {
    const start = new Date(m.starts_at).getTime()
    const end = new Date(m.ends_at).getTime()
    const status = now.getTime() < start ? 'Scheduled' : now.getTime() > end ? 'Ended' : 'Live'
    const people = (attendeesOf[m.id] ?? []).map((a) => a.profile_id)
    return {
      id: m.id,
      project: m.project_id,
      title: m.title,
      host: m.host_id ?? people[0] ?? '',
      people: m.host_id && !people.includes(m.host_id) ? [m.host_id, ...people] : people,
      status,
      when: meetingLabel(m.starts_at, now),
      startsAt: m.starts_at,
      endsAt: m.ends_at,
      length: status === 'Ended' ? lengthLabel(m.starts_at, m.ends_at) : undefined,
      agenda: m.agenda ?? undefined,
      repeats: m.repeats ?? undefined
    }
  })

  // Milestones
  TIMELINE = {}
  for (const m of rows.milestones) {
    ;(TIMELINE[m.project_id] ??= []).push({
      name: m.name,
      date: dayOnly(m.due_on),
      dueOn: m.due_on,
      done: !!m.done_at
    })
  }

  // Notices: the ones sent to you. You also see the ones you sent; those aren't your Today.
  const artifactsOfNotice = group(rows.noticeArtifacts, (n) => n.notice_id)
  const meetingOf = new Map(rows.meetings.map((m) => [m.id, m]))
  INBOX = rows.notices
    .filter((n) => n.recipient_id === ME.id)
    .map((n) => {
      const meeting = n.meeting_id ? meetingOf.get(n.meeting_id) : undefined
      return {
        id: n.id,
        kind: n.kind,
        from: n.sender_id ?? '',
        project: n.project_id,
        summary: n.summary,
        time: ageLabel(n.created_at, now),
        at: n.created_at,
        unread: !n.read_at,
        done: !!n.done_at,
        decision: n.decision_id ?? undefined,
        body: n.body ?? '',
        author: n.by_whyspace
          ? { kind: 'ai' as const, name: 'Whyspace' }
          : { kind: 'person' as const, name: name(n.sender_id) },
        source: n.source ?? '',
        relatedArtifacts: (artifactsOfNotice[n.id] ?? []).map((a) => ({
          id: a.artifact_id,
          context: a.context ?? ''
        })),
        to: [n.recipient_id],
        meeting: meeting
          ? {
              sessionId: meeting.id,
              startsAt: meeting.starts_at,
              endsAt: meeting.ends_at,
              timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
              agenda: meeting.agenda ?? undefined
            }
          : undefined,
        need: n.need ?? undefined,
        task: n.knot_id ?? undefined,
        touches: n.touches ?? undefined,
        options: Array.isArray(n.choices)
          ? (n.choices as { label: string; decision: string }[])
          : undefined
      }
    })
  SKIPPED = rows.skipped

  // Who's working on what
  ACTIVITY_ROWS = rows.activity
  ACTIVITY = activityOf(ACTIVITY_ROWS, now)

  WORKED_AT = {}
  WORKED_TOOL = {}
  for (const w of rows.work) {
    WORKED_AT[w.project_id] = new Date(w.last_at).getTime()
    WORKED_TOOL[w.project_id] = w.tool ?? undefined
  }

  // Summaries: the newest of each kind wins (rows come oldest first).
  PART_SUMMARY = {}
  PROJECT_DECISION_SUMMARY = {}
  WEEK_SUMMARY = {}
  for (const s of rows.summaries) {
    if (s.kind === 'week') {
      if (!s.profile_id || s.profile_id === ME.id) WEEK_SUMMARY[s.project_id] = s.body
    } else if (s.thread_id) PART_SUMMARY[s.thread_id] = s.body
    else PROJECT_DECISION_SUMMARY[s.project_id] = s.body
  }

  // Context docs, and the newest change each is written from, counted as the context job counts it
  // (supabase/functions/duet/context/material.ts): for a thread, its decisions (archived ones too), artifacts and
  // knots; for a project, its threads' docs and what belongs to no thread. A doc is behind when its newest change
  // came after the moment it covers.
  CONTEXT_DOCS = {}
  for (const c of rows.contextDocs) {
    CONTEXT_DOCS[contextKey(c.project_id, c.thread_id)] = {
      id: c.id,
      project: c.project_id,
      thread: c.thread_id ?? undefined,
      body: c.body ?? undefined,
      number: c.number,
      byWhyspace: c.by_whyspace,
      writtenBy: c.written_by ?? undefined,
      writtenAt: c.written_at ?? undefined,
      coversAt: c.covers_at,
      writingUntil: c.writing_until ?? undefined
    }
  }
  CONTEXT_NEWEST = {}
  const newer = (key: string, at: string | null): void => {
    if (at && (!CONTEXT_NEWEST[key] || timeOf(at) > timeOf(CONTEXT_NEWEST[key])))
      CONTEXT_NEWEST[key] = at
  }
  for (const list of [rows.decisions, rows.knots])
    for (const x of list) newer(contextKey(x.project_id, x.thread_id), x.updated_at)
  // An archived artifact counts by when it was archived (Dec 6): archiving keeps its own time, but changes what the
  // doc should say. duet/context/material.ts reads the same.
  const changedAt = (a: (typeof rows.artifacts)[number]): string => a.archived_at ?? a.updated_at
  for (const a of rows.artifacts) newer(contextKey(a.project_id, a.thread_id), changedAt(a))
  // An artifact's doc also mentions what it was built from, and when that changed since. An archived one's doesn't.
  const artifactRow = new Map(rows.artifacts.map((a) => [a.id, a]))
  for (const l of rows.artifactSources) {
    const a = artifactRow.get(l.artifact_id)
    if (!a || a.archived_at) continue
    const source = artifactRow.get(l.source_id)
    newer(contextKey(a.project_id, a.thread_id), l.created_at)
    newer(contextKey(a.project_id, a.thread_id), source ? changedAt(source) : null)
  }
  for (const c of rows.contextDocs) if (c.thread_id) newer(contextKey(c.project_id), c.written_at)

  // What each Duet did, oldest first. Your own Duet's lines are the ones Today and the Duet show.
  const clock = new Intl.DateTimeFormat('en-US', {
    hour: 'numeric',
    minute: '2-digit',
    hourCycle: 'h23'
  })
  DUET_LOG = rows.duetActions.map((a) => {
    const ago = daysAgo(a.happened_at, now)
    return {
      id: a.id,
      owner: a.owner_id,
      kind: a.kind,
      // A precedent is the Duet's own person. A line whose teammate is gone has nobody to name.
      who: a.teammate_id ?? (a.kind === 'precedent' ? a.owner_id : ''),
      text: a.summary,
      message: a.question ?? undefined,
      decision: a.decision_id ?? undefined,
      project: a.project_id,
      when: clock.format(new Date(a.happened_at)),
      at: a.happened_at,
      day: ago <= 0 ? 'today' : ago === 1 ? 'yesterday' : 'earlier',
      where: a.where_said ?? undefined,
      part: a.thread_id ?? undefined,
      touches: a.touches_decision_id ?? undefined,
      save: a.save_as ?? undefined,
      sure: a.sure ?? undefined,
      answer: a.answer ?? undefined,
      saved: a.saved_decision_id ?? undefined,
      draft: a.draft ?? undefined,
      draftFrom: a.draft_from ?? undefined
    }
  })

  SAVED_VIEWS = rows.savedViews
  SETTINGS = rows.settings.find((s) => s.profile_id === ME.id) ?? null
  TOOL_CHATS = rows.toolChats
}

// The desktop app has two windows that each load what they show: Whyspace's own and the overlay over other
// apps (screens/overlay-window.tsx). After one of them saves a change, the other loads again, so a card
// answered in one leaves the other and the count stays right.
const saves =
  platform.kind === 'desktop' && typeof BroadcastChannel !== 'undefined'
    ? new BroadcastChannel('whyspace-saved')
    : null
export const announceChange = (): void => saves?.postMessage('saved')
export function hearChanges(): () => void {
  if (!saves) return () => undefined
  let wait: ReturnType<typeof setTimeout> | undefined
  // Several saves in a row load once.
  const hear = (): void => {
    clearTimeout(wait)
    wait = setTimeout(() => void loadWorkspace().catch(() => undefined), 300)
  }
  saves.addEventListener('message', hear)
  return () => {
    clearTimeout(wait)
    saves.removeEventListener('message', hear)
  }
}

// Saves a change, then reloads so every screen shows it. When it doesn't work, says why
// and reloads anyway, so nothing shows a change that didn't happen.
// `preview` shows the change before it's saved (above). `failed` is what the toast says if it doesn't save, in
// plain words ("Couldn't pin Whiskr. Try again."); without it the toast says what went wrong. `quiet` keeps the
// toast back for an error the screen shows itself, like an edit someone else's newer version turned away.
export async function change(
  work: () => Promise<unknown>,
  done?: string,
  {
    preview,
    failed,
    quiet
  }: { preview?: Preview; failed?: string; quiet?: (e: unknown) => boolean } = {}
): Promise<boolean> {
  const id = preview ? ++previewCount : 0
  if (preview) {
    previews.set(id, preview)
    reshape()
  }
  try {
    await work()
    announceChange()
    await loadWorkspace()
    if (id) {
      previews.delete(id)
      reshape()
    }
    if (done) toast(done)
    return true
  } catch (e) {
    if (id) {
      previews.delete(id)
      reshape()
    }
    if (!quiet?.(e)) toast.error(failed ?? errorText(e))
    await loadWorkspace().catch(() => undefined)
    return false
  }
}

// Saves a change to a project, shown at once. Archiving it notes that you did, which the database records
// itself (it ignores what the app sends): the preview only shows it straight away.
export const saveProject = (
  id: string,
  patch: Parameters<typeof updateProject>[1],
  done?: string,
  failed?: string
): Promise<boolean> => {
  const shown =
    patch.archived_at === undefined
      ? patch
      : { ...patch, archived_by: patch.archived_at ? ME.id : null, archived_tool: null }
  return change(() => updateProject(id, patch), done, {
    preview: previewRows('projects', (ps) => ps.map((p) => (p.id === id ? { ...p, ...shown } : p))),
    failed
  })
}

// Takes an invite sent to your email and opens its workspace. False when it didn't work: a toast
// said why, and the invites loaded again.
export const joinWorkspace = (invite: MyInvite): Promise<boolean> =>
  change(
    async () => chooseWorkspace(await acceptMyInvite({ id: invite.id })),
    `You’re in ${invite.workspace_name}`
  )

// ---- Context docs -----------------------------------------------------------------

// Where a context doc is kept: a thread's under its id, a project's own under its project.
export const contextKey = (project: string, thread?: string | null): string =>
  thread ?? `project:${project}`

// A moment the database wrote, as a number to compare: '-infinity' and nothing come before everything.
export const timeOf = (at: string | null | undefined): number => {
  if (!at || at === '-infinity') return Number.NEGATIVE_INFINITY
  const ms = Date.parse(at)
  return Number.isNaN(ms) ? Number.NEGATIVE_INFINITY : ms
}

// After Whyspace writes a context doc (app/context-docs.ts), only the docs load again.
// Loads again only what each decision reaches, after Whyspace read a decision against the docs
// (app/doc-checks.ts), so Artifacts affected and a doc's out-of-date card follow without a whole load.
export async function reloadReach(): Promise<void> {
  const { data, error } = await loadReach()
  if (error || !data || !last) return
  last = { ...last, rows: { ...last.rows, reach: data } }
  reshape()
}

export async function reloadContextDocs(): Promise<void> {
  const docs = await loadContextDocs()
  if (!last) return
  last = { ...last, rows: { ...last.rows, contextDocs: docs } }
  reshape()
}

// Like change(), for a save whose screen answers its own refusals (the context card's "changed while you were
// editing"): it shows `preview` until the save is back and loads again either way, but throws what went wrong
// instead of toasting it.
export async function changeQuietly<T>(work: () => Promise<T>, preview?: Preview): Promise<T> {
  const id = preview ? ++previewCount : 0
  if (preview) {
    previews.set(id, preview)
    reshape()
  }
  try {
    const done = await work()
    announceChange()
    await loadWorkspace()
    return done
  } catch (e) {
    await loadWorkspace().catch(() => undefined)
    throw e
  } finally {
    if (id) {
      previews.delete(id)
      reshape()
    }
  }
}

// ---- Lookups --------------------------------------------------------------------

export const projectName = (id: string): string => PROJECTS.find((p) => p.id === id)?.name ?? ''
// The workspace a project of yours is in, which may not be the one the app is showing.
export const workspaceOfProject = (id: string): string | undefined => PROJECT_WORKSPACE[id]
export const projectIdOf = (idOrName: string): string =>
  PROJECTS.find((p) => p.id === idOrName || p.name === idOrName)?.id ?? idOrName

export const personName = (id: string): string => PEOPLE[id]?.name ?? ''
export const firstName = (id: string): string => personName(id).split(' ')[0]
// Whether someone is in the workspace showing now, so new work, chats and questions can go to
// them. Someone who left keeps their name on past work, and nothing new goes to them.
export const stillHere = (id: string | null | undefined): boolean =>
  !!id && !!PEOPLE[id] && !PEOPLE[id].left
// Whether someone is in a project now. Someone who left it keeps their name on its past work, and
// nothing new from it goes to them.
export const inProjectNow = (project: string, id: string | null | undefined): boolean =>
  !!id && !!PROJECTS.find((p) => p.id === project)?.members.includes(id)
// Who answered an open question, when that wasn't whoever asked it. Anyone in a project can decide
// its open questions, edit its decisions, archive them and bring them back (Nov 25).
export const answeredBy = (d: Decision): string | undefined =>
  d.status === 'decided' &&
  d.decidedBy &&
  d.decidedBy !== d.owner &&
  !d.deciders?.includes(d.decidedBy)
    ? d.decidedBy
    : undefined

// A project's archived decisions, newest archived first, for the Archived view.
// One that became another decision's next version isn't archived work: it lives on in that one's History.
export const archivedDecisions = (projectId: string): Decision[] =>
  ALL_DECISIONS.filter((d) => d.project === projectId && d.archivedAt && !d.foldedInto).sort(
    (a, b) => (b.archivedAt ?? '').localeCompare(a.archivedAt ?? '')
  )

// A project's archived artifacts, newest archived first, for the Archived view.
export const archivedArtifacts = (projectId: string): Artifact[] =>
  ALL_ARTIFACTS.filter((a) => a.project === projectId && a.archivedAt).sort((a, b) =>
    (b.archivedAt ?? '').localeCompare(a.archivedAt ?? '')
  )

// An artifact, archived or not, for its overlay.
export const artifactById = (id?: string): Artifact | undefined =>
  id ? ALL_ARTIFACTS.find((a) => a.id === id) : undefined

// A decision, or one a current decision replaced (for "What it replaced").
// A decision that became another one's next version opens as that one.
export const decisionById = (id?: string): Decision | undefined => {
  if (!id) return undefined
  const d = DECISIONS.find((x) => x.id === id) ?? ALL_DECISIONS.find((x) => x.id === id)
  return d?.foldedInto && d.foldedInto !== id ? (decisionById(d.foldedInto) ?? d) : d
}

export const threadsOf = (projectId: string): Thread[] => THREADS[projectId] ?? []
export const threadById = (id: string): Thread | undefined =>
  Object.values(THREADS)
    .flat()
    .find((t) => t.id === id)

// Where a decision reaches: the artifacts it affects. An entry with a knot needs an update until that
// knot is tied, and a doc Whyspace found still saying something else (`outOfDate`: "Still says $12 a
// month") until the doc follows the decision; otherwise the artifact already follows it.
export function reachOf(decisionId: string, tasks: Task[] = TASKS) {
  return (REACH[decisionId] ?? []).flatMap((entry) => {
    const artifact = ARTIFACTS.find((a) => a.id === entry.artifact)
    if (!artifact) return []
    const task = tasks.find((t) => t.id === entry.task)
    const outOfDate = entry.outOfDate
    const needsUpdate = (!!task && task.status !== 'done') || !!outOfDate
    return [{ artifact, task, outOfDate, seen: [] as string[], needsUpdate }]
  })
}

// The day a decision sits on: the day it was made, or for an open question, the day it's due.
export const decisionDay = (d: Decision): number | undefined =>
  d.status === 'open' ? (d.dueOn ? dayOfDate(d.dueOn) : undefined) : dayNumber(d.at)

// The next milestone that isn't done yet.
export const nextMilestone = (projectId: string) => TIMELINE[projectId]?.find((m) => !m.done)

// Everything in a project that waits on you, in two kinds. One rule, used by Today, the
// rail badges and the project's Home:
// - decide: decisions you were asked to review, your open questions, your clashes (clash), and a
//   teammate's decision that goes against one of yours (clashed: `decision` is theirs)
// - do: your open knots, including the update knots Whyspace adds when a decision changes your work
export type NeedsYou =
  | {
      kind: 'decide'
      id: string
      decision: Decision
      // update: "Update Ana's decision?" on a decision of yours. exception: "Add this exception to
      // your rule?" on one of yours.
      ask: 'review' | 'answer' | 'clash' | 'clashed' | 'update' | 'exception'
    }
  | { kind: 'do'; id: string; task: Task }

const dueSort = (t: Task): string => t.dueOn ?? '9999-12-31'

export function needsYou(projectId: string, tasks: Task[] = TASKS): NeedsYou[] {
  const asked = INBOX.filter((i) => i.project === projectId && i.need === 'decide' && !i.done).map(
    (i) => i.decision
  )
  // A clash shows once to each of its two people. Yours stops waiting on you once you kept yours
  // with your reason, asked the other person why, or said you're done with it. A teammate's
  // decision that goes against one of yours waits until you've talked it over or said "Got it".
  // Either way it stays a clash until one side changes.
  const open = new Map(CLASHES.filter((c) => c.open).map((c) => [c.id, c]))
  const clashWaits = (d: Decision): boolean => {
    const c = d.clashId ? open.get(d.clashId) : undefined
    if (!c) return false
    if (d.owner === ME.id) return !c.answer && !c.asked && !c.done
    return !c.done && decisionById(c.clashesWith)?.owner === ME.id
  }
  const decide = DECISIONS.filter(
    (d) =>
      d.project === projectId &&
      (d.updateId || d.exceptionId
        ? d.owner === ME.id
        : d.clashId
          ? clashWaits(d)
          : d.status === 'open'
            ? d.owner === ME.id
            : asked.includes(d.id))
  )
  const mine = tasks
    .filter(
      (t) =>
        t.project === projectId &&
        (t.owner === ME.id || !!t.assignees?.includes(ME.id)) &&
        t.status !== 'done'
    )
    .sort((a, b) => dueSort(a).localeCompare(dueSort(b)))
  return [
    ...decide.map((decision) => ({
      kind: 'decide' as const,
      id: decision.id,
      decision,
      ask: decision.exceptionId
        ? ('exception' as const)
        : decision.updateId
          ? ('update' as const)
          : decision.clashId
            ? decision.owner === ME.id
              ? ('clash' as const)
              : ('clashed' as const)
            : decision.status === 'open'
              ? ('answer' as const)
              : ('review' as const)
    })),
    ...mine.map((task) => ({ kind: 'do' as const, id: task.id, task }))
  ]
}

// The pictures that show first (people's photos), fetched while Whyspace opens so they're there
// when the page is: nothing develops on its own after the opening (Keller, Dec 2). It waits at most `ms`, and keeps
// the pictures so the browser holds them while the app is open.
const warm = new Map<string, HTMLImageElement>()
export function warmPictures(ms = 2500): Promise<void> {
  const urls = Object.values(PEOPLE)
    .flatMap((p) => (p.photo ? [p.photo] : []))
    .filter((u) => !warm.has(u))
  if (!urls.length) return Promise.resolve()
  const all = Promise.all(
    urls.map((url) => {
      const img = new Image()
      img.src = url
      warm.set(url, img)
      return img.decode().catch(() => undefined)
    })
  )
  return Promise.race([all.then(() => undefined), new Promise<void>((r) => setTimeout(r, ms))])
}
