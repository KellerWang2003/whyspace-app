import { toast } from 'sonner'
import { errorText, fileLink } from '@/lib/data'
import { ageLabel, clockLabel, daysAgo, formatDate, listWhen, sentence } from '@/lib/format'
import { hostingOf } from '@/lib/artifact-sources'
import { platform } from '@/lib/platform'
import { linkTo } from '@/lib/router'
import {
  ACTIVITY,
  DECISIONS,
  DECISION_VERSIONS,
  ME,
  firstName,
  reachOf,
  stillHere,
  type Activity,
  type Artifact,
  type Decision,
  type DocVersion,
  type Task
} from '@/lib/workspace'
import { isDoc } from './artifact-doc'
import { pigmentOf } from './hifi-model'
import { threadOf } from './threads'
import type { Item } from './work'

// What an artifact's card says (components/app/artifact-card.tsx) and its drawer (components/app/artifact-drawer.tsx):
// where it lives, its one status line, and what changed since you looked. No components here, so it imports anywhere.

const hostOf = (url: string) => url.replace(/^https?:\/\//, '').split('/')[0]

// The color an artifact's picture is drawn in: its thread's, or the theme's gray when it has no thread.
export const accentOf = (a: Pick<Item, 'project' | 'part'>) =>
  a.part ? pigmentOf(threadOf(a.project, a.part)) : undefined

// When a decision last changed: its newest version, or when it was logged.
export const decisionChangedAt = (d: Decision): string =>
  DECISION_VERSIONS[d.id]?.[0]?.at ?? d.decidedAt ?? d.loggedAt ?? d.at

// The decisions an artifact follows, the knots that still need to update it, the decisions a doc of it
// still says something else than (`behind`, with what it still says), and who is in it now.
export function stateOf(a: Artifact, tasks: Task[]) {
  const follows = DECISIONS.filter(
    (d) =>
      reachOf(d.id, tasks).some((r) => r.artifact.id === a.id) ||
      d.evidence?.some((e) => e.artifact === a.id)
  )
  const due = DECISIONS.flatMap((d) =>
    reachOf(d.id, tasks)
      .filter((r) => r.artifact.id === a.id && r.needsUpdate)
      .map((r) => ({ decision: d, ...r }))
  )
  const tasksDue = [
    ...new Set(due.flatMap((r) => (r.task && r.task.status !== 'done' ? [r.task] : [])))
  ]
  const pending = tasksDue.map((task) => ({
    task,
    decision: DECISIONS.find((d) => d.id === task.decision) ?? follows[0]
  }))
  // The decision that changed last first, so the card leads with the newest change.
  const behind = due
    .flatMap((r) => (r.outOfDate ? [{ decision: r.decision, says: r.outOfDate }] : []))
    .sort((x, y) => (decisionChangedAt(y.decision) > decisionChangedAt(x.decision) ? 1 : -1))
  const working = ACTIVITY.find((x) => x.artifact === a.id && x.state === 'active')
  return { follows, pending, behind, working }
}

// "Figma · Whiskr / App", "GitHub · ai-studio/recall", "Uploaded · notes.pdf", or a link's site.
export function captionOf(a: Item): string {
  if (hostingOf(a) === 'hosted') return a.where || (a.file ? 'Uploaded' : 'Saved as text')
  const host = a.url ? hostOf(a.url) : ''
  if (a.source === 'Link' || a.source === 'Vercel' || a.source === 'Loom') return a.where || host
  const where = a.where && a.where.toLowerCase() !== host.toLowerCase() ? a.where : ''
  return where ? `${a.source} · ${where}` : a.source
}

// Who is in it right now, through which tool, and for how long: from the activity rows.
export const onItOf = (a: Pick<Artifact, 'id'>): Activity[] =>
  ACTIVITY.filter((x) => x.artifact === a.id && x.state === 'active' && stillHere(x.who))

// The card's one status line, by what matters most: someone is on it now, it changed since you looked, it needs an
// update, or when it last changed and by whom (Keller, Nov 23). `tool` is the AI tool that saved a doc's newest
// version, shown by its logo.
export type ArtifactStatus =
  | { kind: 'on'; who: string[]; tool?: string; for?: string }
  | { kind: 'changed'; text: string; tool?: string }
  | { kind: 'update'; reason?: string }
  | { kind: 'quiet'; text: string; tool?: string }

// "today", "yesterday", "Nov 18": when, inside a status line.
function dayWord(iso: string, now: Date) {
  const days = daysAgo(iso, now)
  if (days <= 0) return 'today'
  if (days === 1) return 'yesterday'
  return formatDate(iso)
}
// "today", "yesterday", "on Thursday", "on Nov 12": when, inside a sentence.
const weekday = new Intl.DateTimeFormat('en-US', { weekday: 'long' })
export function onDay(iso: string, now = new Date()) {
  const days = daysAgo(iso, now)
  if (days <= 0) return 'today'
  if (days === 1) return 'yesterday'
  if (days < 7) return `on ${weekday.format(new Date(iso))}`
  return `on ${formatDate(iso)}`
}

// Never changed since it was added: its two times are the same to the minute.
const neverChanged = (a: Item) => !a.at || !a.added || a.at.slice(0, 16) <= a.added.slice(0, 16)

// A Google Drive file changes in Drive, by whoever, and Whyspace reading its words isn't a change (Keller, Dec 11): when
// it last changed in Drive after it was added here, as of the copy Whyspace read.
const driveChangedAt = (a: Item): string | undefined =>
  a.drive?.modifiedAt && a.added && a.drive.modifiedAt > a.added ? a.drive.modifiedAt : undefined
const nameOf = (id: string) => (id === ME.id ? 'you' : firstName(id) || 'someone')

// Who saved a version (Keller, Nov 23): "Keller’s Claude" or "Your ChatGPT" when an AI tool saved it for them,
// "Trevor" or "You" when they saved it in Whyspace.
export function savedByOf(v: Pick<DocVersion, 'by' | 'tool'>): string {
  const mine = v.by === ME.id
  const name = (v.by && firstName(v.by)) || 'Someone'
  if (v.tool) return mine ? `Your ${v.tool}` : `${name}’s ${v.tool}`
  return mine ? 'You' : name
}

// When, after a dot: "2h" today, then "Yesterday", "Fri" within the week, "Nov 19" before.
export function savedWhen(iso: string, now = new Date()): string {
  return daysAgo(iso, now) <= 0 ? ageLabel(iso, now) : listWhen(iso, now)
}

// When, in the list of versions: "Today, 9:40", "Yesterday", "Fri", "Nov 19".
export function versionWhen(iso: string, now = new Date()): string {
  return daysAgo(iso, now) <= 0 ? `Today, ${clockLabel(iso)}` : listWhen(iso, now)
}

// "Edited Nov 18 by Trevor", "Added today by Christine", "Pushed yesterday by Jordan". A doc kept here says who saved
// its newest version: "Keller’s Claude saved v3 · 2h".
export function lastChangeOf(a: Item, now = new Date()): string {
  if (a.drive) {
    const changed = driveChangedAt(a)
    if (changed) return `Changed in Drive ${dayWord(changed, now)}`
    if (!a.added) return ''
    return `Added ${dayWord(a.added, now)}${a.owner ? ` by ${nameOf(a.owner)}` : ''}`
  }
  const last = a.versions?.[0]
  if (last?.tool) return `${savedByOf(last)} saved v${last.number} · ${savedWhen(last.at, now)}`
  if (last)
    return `${last.number === 1 ? 'Added' : 'Edited'} ${dayWord(last.at, now)} by ${last.by ? nameOf(last.by) : 'someone'}`
  const at = a.at ?? a.added
  if (!at) return a.owner ? `Added by ${nameOf(a.owner)}` : ''
  const verb = neverChanged(a) ? 'Added' : a.source === 'GitHub' ? 'Pushed' : 'Edited'
  return `${verb} ${dayWord(at, now)}${a.owner ? ` by ${nameOf(a.owner)}` : ''}`
}

// When it last changed: its newest version, or when it was changed or added. A Drive file: when it was deleted there,
// or last changed there, or added here.
export const changedAtOf = (a: Item): string | undefined =>
  a.drive
    ? (a.drive.goneAt ?? driveChangedAt(a) ?? a.added)
    : (a.versions?.[0]?.at ?? a.at ?? a.added)

// Added and never changed since: a tile's status says New, not Changed.
export function isNewArtifact(a: Item): boolean {
  if (a.drive) return !driveChangedAt(a)
  const last = a.versions?.[0]
  return last ? last.number === 1 : neverChanged(a)
}

// Who changed it last and how, without when, for a row whose time sits at its right end (Keller, Dec 5): "Kelly
// edited", "You added", "Jordan pushed", "Keller’s Claude saved v3".
export function changeWordsOf(a: Item): string {
  if (a.drive) {
    if (driveChangedAt(a)) return 'Changed in Drive'
    const who = a.owner ? (a.owner === ME.id ? 'You' : firstName(a.owner) || 'Someone') : ''
    return who ? `${who} added` : ''
  }
  const last = a.versions?.[0]
  if (last?.tool) return `${savedByOf(last)} saved v${last.number}`
  const by = last ? last.by : a.owner
  const who = by ? (by === ME.id ? 'You' : firstName(by) || 'Someone') : 'Someone'
  if (!last && !changedAtOf(a)) return by ? `${who} added` : ''
  const verb = isNewArtifact(a) ? 'added' : !last && a.source === 'GitHub' ? 'pushed' : 'edited'
  return `${who} ${verb}`
}

export function statusOfArtifact(
  a: Item,
  tasks: Task[],
  since: string,
  now = new Date(),
  // Without it, who is on it is left out: a card shows them as faces on its picture instead.
  presence = true
): ArtifactStatus {
  const on = presence ? onItOf(a) : []
  if (on.length)
    return {
      kind: 'on',
      who: [...new Set(on.map((x) => x.who))],
      tool: on[0].tool,
      for: on[0].since
    }
  // Your own changes aren't news to you. A doc's versions say who changed it last. A Drive file changed in Drive is
  // news to everyone (Drive knows who changed it, Whyspace doesn't); added by someone else, it's new.
  const last = a.versions?.[0]
  const inDrive = a.drive ? driveChangedAt(a) : undefined
  const at = a.drive ? (inDrive ?? a.added) : last ? last.at : a.at
  const by = a.drive ? (inDrive ? undefined : a.owner) : last ? last.by : a.owner
  if (at && at > since && by !== ME.id)
    return { kind: 'changed', text: lastChangeOf(a, now), tool: last?.tool }
  const { pending, behind } = stateOf(a, tasks)
  if (pending.length || behind.length)
    return { kind: 'update', reason: (behind[0]?.decision ?? pending[0].decision)?.title }
  return { kind: 'quiet', text: lastChangeOf(a, now), tool: last?.tool }
}

// "Kelly is on it", "You're on it", "Kelly and Trevor are on it".
export function onItWords(who: string[]): { names: string; rest: string } {
  const names = who.map((id) => (id === ME.id ? 'You' : firstName(id) || 'Someone'))
  if (names.length === 1)
    return { names: names[0], rest: names[0] === 'You' ? '’re on it' : ' is on it' }
  return {
    names: `${names[0]} and ${names.length === 2 ? names[1] : `${names.length - 1} more`}`,
    rest: ' are on it'
  }
}

// The tray's label in the drawer: "Since you looked on Thursday".
export function lookedWords(since: string, now = new Date()): string {
  const days = daysAgo(since, now)
  if (days <= 0) return 'Since you looked earlier today'
  return `Since you looked ${onDay(since, now)}`
}

const COUNT = ['No', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine']

// What changed since you looked, in one or two plain sentences. Whyspace writes it from what changed (who changed it,
// what it's on now, decisions behind it decided or edited since) until the Duet's AI can say more.
export function summaryOf(
  a: Item,
  follows: Decision[],
  since: string,
  now = new Date()
): string | undefined {
  // Like the status line, what you did yourself isn't news to you.
  const lines: string[] = []
  if (a.versions?.length) {
    // A doc kept here: the versions others saved since, by what their notes say changed. The drawer says who saved
    // the newest just above, so its note can stand alone.
    const fresh = a.versions.filter((v) => v.at > since && v.by !== ME.id)
    const v = fresh[0]
    if (v && fresh.length === 1 && v.note && v === a.versions[0]) lines.push(sentence(v.note))
    else if (fresh.length === 1)
      lines.push(
        `${savedByOf(v)} saved v${v.number} ${onDay(v.at, now)}${v.note ? `: ${sentence(v.note)}` : '.'}`
      )
    else if (v)
      lines.push(
        `${COUNT[fresh.length] ?? fresh.length} new versions since, the latest from ${savedByOf(v)}${v.note ? `: ${sentence(v.note)}` : '.'}`
      )
  } else if (a.at && a.at > since && a.owner !== ME.id) {
    const what = neverChanged(a)
      ? 'added it'
      : a.source === 'GitHub'
        ? 'pushed new commits'
        : 'edited it'
    lines.push(
      `${firstName(a.owner) || 'Someone'} ${what} ${onDay(a.at, now)}${a.version ? `, and it’s on ${a.version} now` : ''}.`
    )
  }
  const news = follows
    .flatMap((d) => {
      // Edited since by someone else: the newest version is the news.
      const v = DECISION_VERSIONS[d.id]?.[0]
      if (v && v.number > 1 && v.at > since && v.by && v.by !== ME.id)
        return [{ d, at: v.at, by: v.by, verb: v.kind === 'decided' ? 'decided' : 'edited' }]
      if (d.loggedAt > since && d.owner !== ME.id && d.status === 'decided')
        return [{ d, at: d.loggedAt, by: d.owner, verb: 'decided' }]
      return []
    })
    .sort((x, y) => y.at.localeCompare(x.at))
  if (news.length === 1) {
    const { d, by, verb } = news[0]
    lines.push(`${firstName(by) || 'Someone'} ${verb} “${d.title}”, a decision behind it.`)
  } else if (news.length > 1) {
    lines.push(
      `${COUNT[news.length] ?? news.length} decisions behind it changed since, the latest “${news[0].d.title}”.`
    )
  }
  return lines.length ? lines.join(' ') : undefined
}

// "Open in Figma", "Open in GitHub", or "Open" for a file kept here, a doc (it opens to read in Whyspace) or a plain
// site.
export function openLabel(a: Item): string | undefined {
  if (a.file || isDoc(a)) return 'Open'
  if (!a.url) return undefined
  if (['Link', 'Vercel', 'PDF', 'Markdown', 'Word', 'Whyspace'].includes(a.source)) return 'Open'
  return `Open in ${a.source}`
}

export function openInTool(a: Item) {
  if (a.file) platform.openExternalSoon(fileLink(a.file)).catch((e) => toast.error(errorText(e)))
  else if (a.url) platform.openExternal(a.url)
  else toast('No link yet')
}

// Copies the artifact's link: it opens the web app on the artifact's drawer, for anyone in the project. Where the
// browser won't copy, the toast shows the link to copy by hand.
export function copyArtifactLink(a: Pick<Item, 'id' | 'project'>) {
  const link = linkTo(`/p/${a.project}/artifacts/${a.id}`)
  const copied = navigator.clipboard?.writeText(link) ?? Promise.reject(new Error('No clipboard'))
  copied.then(
    () => toast('Link copied'),
    () => toast.error('Copying didn’t work. Copy the link from here.', { description: link })
  )
}
