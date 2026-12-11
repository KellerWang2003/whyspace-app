// Everything the screens read and write. The database's access rules decide
// what comes back, so these queries never filter by "is this person allowed".
import { FunctionsFetchError, FunctionsHttpError } from '@supabase/supabase-js'
import { every } from './every'
import { sentence, toDay } from './format'
import { platform } from './platform'
import type { PracticeSeed } from './practice'
import { WEB_APP_URL } from './router'
import { projectUrl, supabase } from './supabase'
import type { Database, Json, Tables } from './database.types'

type Enums = Database['public']['Enums']
export type DecisionState = Enums['decision_state']
export type KnotState = Enums['knot_state']
export type KnotPriority = Enums['knot_priority']
export type MarkColor = Enums['mark_color']
export type ThreadColor = Enums['thread_color']
export type ArtifactKindRow = Enums['artifact_kind']
export type ClashAnswer = Enums['clash_answer']
export type ViewsPage = Enums['views_page']

// The database's own functions refuse with a sentence written for the person reading it, and a
// code that says what kind of refusal it is (42501: not allowed, P0002: not here anymore).
function fail(error: { message: string; code?: string } | null): void {
  if (error) throw Object.assign(new Error(error.message), { code: error.code })
}

// The kind of refusal behind an error from the database, when it has one.
export const errorCode = (e: unknown): string | undefined =>
  e && typeof e === 'object' && 'code' in e && typeof e.code === 'string' ? e.code : undefined

const CANT_REACH = "Can't reach Whyspace. Check your internet connection."
const SOMETHING_WRONG = 'Something went wrong. Try again in a moment.'

// The sentence to show a person when something they tried didn't work.
export function errorText(e: unknown): string {
  if (e instanceof Error && e.message) {
    if (/failed to fetch|network/i.test(e.message)) return CANT_REACH
    if (/row-level security|permission denied/i.test(e.message)) {
      return "You can't change that. Only the person it belongs to can."
    }
    return e.message
  }
  return SOMETHING_WRONG
}

const CONTEXT_DOC_COLUMNS =
  'id, project_id, thread_id, body, number, by_whyspace, written_by, written_at, covers_at, writing_until' as const

// What each decision reaches: the artifacts it affects, with what a doc still says when Whyspace
// found it out of date with the decision (`out_of_date`). A database that doesn't keep that yet
// (its migration hasn't run) loads without it.
type ReachRow = {
  decision_id: string
  artifact_id: string
  knot_id: string | null
  out_of_date: string | null
}
export async function loadReach(): Promise<{
  data: ReachRow[] | null
  error: { message: string; code?: string } | null
}> {
  const read = await every(
    () =>
      supabase.from('decision_artifacts').select('decision_id, artifact_id, knot_id, out_of_date'),
    'decision_id',
    'artifact_id'
  )
  if (read.error?.code !== '42703') return read
  const old = await every(
    () => supabase.from('decision_artifacts').select('decision_id, artifact_id, knot_id'),
    'decision_id',
    'artifact_id'
  )
  return { data: old.data?.map((r) => ({ ...r, out_of_date: null })) ?? null, error: old.error }
}

// Everything the app shows, in one go. Every query is scoped by the access rules:
// the workspaces you're in and who else is in them, the projects you're in (every project,
// for a member of the workspace) and what's in those projects. Chats and your chats with your
// Duet load beside it (loadChatRows, loadDuetRows).
export async function loadWorkspaceRows() {
  const creditsRead = loadAiCredits()
  const workRead = loadWork()
  const driveRead = loadDriveRows()
  const q = await Promise.all([
    every(() => supabase.from('workspaces').select('id, name, owner_id, ai_on')),
    every(
      () =>
        supabase
          .from('workspace_members')
          .select('workspace_id, profile_id, joined_at, left_at, limited'),
      'workspace_id',
      'profile_id'
    ),
    // Invites sent to your email, for workspaces you're not in yet.
    supabase.rpc('my_invites'),
    // Invites still waiting. Their codes only ever go out in the email, so they aren't here.
    every(() =>
      supabase
        .from('invites')
        .select('id, workspace_id, project_id, email, invited_by, expires_at, created_at')
        .is('accepted_at', null)
        .gt('expires_at', new Date().toISOString())
        .order('created_at')
    ),
    every(() => supabase.from('profiles').select('id, user_id, name, email, title, avatar_path')),
    every(() =>
      supabase
        .from('projects')
        .select(
          'id, workspace_id, name, brief, created_at, created_by, icon, color, cover_path, archived_at, archived_by, archived_tool'
        )
        .order('created_at')
    ),
    every(
      () =>
        supabase
          .from('project_members')
          .select('project_id, profile_id, joined_at, pinned, pin_position, last_seen_at'),
      'project_id',
      'profile_id'
    ),
    every(() =>
      supabase
        .from('threads')
        .select('id, project_id, name, position, color, icon, intent, archived_at')
        .order('position')
    ),
    every(() => supabase.from('hidden_threads').select('thread_id'), 'profile_id', 'thread_id'),
    every(() =>
      supabase
        .from('decisions')
        .select(
          'id, project_id, thread_id, title, why, state, author_id, replaces_id, decided_at, created_at, updated_at, confirmed_by, confirmed_at, logged_by_tool, tool_chat_id, decide_by, withdrawn_at, withdrawn_by, version'
        )
        .order('decided_at')
    ),
    // Every version of what each decision says, newest first, for its History and Latest updates.
    every(() =>
      supabase
        .from('decision_versions')
        .select(
          'decision_id, number, title, why, state, kind, restored_from, was_guess, saved_by, tool, saved_at'
        )
        .order('number', { ascending: false })
    ),
    every(() =>
      supabase
        .from('decision_sources')
        .select('id, decision_id, kind, label, tool, quote, url, artifact_id, created_at')
        .order('created_at')
    ),
    every(() =>
      supabase
        .from('decision_options')
        .select('id, decision_id, title, why_not, position')
        .order('position')
    ),
    every(() =>
      supabase
        .from('decision_replies')
        .select('id, decision_id, author_id, body, created_at')
        .order('created_at')
    ),
    every(
      () => supabase.from('decision_links').select('decision_id, follows_id'),
      'decision_id',
      'follows_id'
    ),
    every(
      () => supabase.from('decision_deciders').select('decision_id, profile_id'),
      'decision_id',
      'profile_id'
    ),
    loadReach(),
    // A clash an AI tool is still asking its person about only loads for that person.
    every(() =>
      supabase
        .from('clashes')
        // Every column, so the short question (Dec 9) comes along where the database has it, and an app
        // newer than the database still loads.
        .select('*')
    ),
    // The clashes you've seen, and the ones you're done with.
    every(
      () => supabase.from('clash_views').select('clash_id, seen_at, done_at'),
      'clash_id',
      'profile_id'
    ),
    every(() =>
      supabase
        .from('knots')
        .select(
          'id, project_id, thread_id, decision_id, title, description, state, priority, assignee_id, created_by, due_on, tied_at, prompt, tool, is_update, created_at, updated_at'
        )
        .order('created_at')
    ),
    every(
      () => supabase.from('knot_assignees').select('knot_id, profile_id'),
      'knot_id',
      'profile_id'
    ),
    every(() =>
      supabase
        .from('knot_comments')
        .select('id, knot_id, author_id, body, created_at')
        .order('created_at')
    ),
    every(() =>
      supabase.from('knot_links').select('knot_id, decision_id, meeting_id, artifact_id')
    ),
    every(() =>
      supabase
        .from('artifacts')
        .select(
          'id, project_id, thread_id, name, kind, source, location, url, file_path, body, summary, version, owner_id, added_by, archived_at, archived_by, created_at, updated_at'
        )
        .order('created_at')
    ),
    // Who saved each version of a doc, from which AI tool and why. Not the text: an older version's loads when
    // someone opens it (versionText, below).
    every(() =>
      supabase
        .from('artifact_versions')
        .select('id, artifact_id, project_id, number, note, saved_by, tool, created_at')
        .order('number', { ascending: false })
    ),
    // What each artifact was built from: other artifacts in its project, in the order they were added.
    every(
      () =>
        supabase
          .from('artifact_sources')
          .select('artifact_id, source_id, project_id, added_by, created_at')
          .order('created_at'),
      'artifact_id',
      'source_id'
    ),
    every(() =>
      supabase
        .from('meetings')
        .select('id, project_id, title, agenda, starts_at, ends_at, repeats, host_id')
        .order('starts_at')
    ),
    every(
      () => supabase.from('meeting_attendees').select('meeting_id, profile_id, response'),
      'meeting_id',
      'profile_id'
    ),
    every(() =>
      supabase.from('milestones').select('id, project_id, name, due_on, done_at').order('due_on')
    ),
    every(() =>
      supabase
        .from('notices')
        .select(
          'id, project_id, recipient_id, sender_id, by_whyspace, kind, need, summary, body, source, touches, choices, decision_id, knot_id, meeting_id, read_at, done_at, created_at'
        )
        .order('created_at', { ascending: false })
    ),
    every(
      () =>
        supabase
          .from('notice_artifacts')
          .select('notice_id, artifact_id, context, position')
          .order('position'),
      'notice_id',
      'artifact_id'
    ),
    every(() =>
      supabase
        .from('skipped_needs')
        .select('id, decision_id, knot_id, notice_id, duet_action_id, skipped_at')
    ),
    every(() => supabase.from('activity').select(ACTIVITY_COLUMNS)),
    every(() =>
      supabase
        .from('summaries')
        .select('id, project_id, thread_id, profile_id, kind, body, written_at')
        .order('written_at')
    ),
    // The context doc at the top of each thread and of each project's Home: its newest version. The older ones
    // load when someone opens its History (loadContextVersions, below).
    every(() => supabase.from('context_docs').select(CONTEXT_DOC_COLUMNS)),
    every(() =>
      supabase
        .from('saved_views')
        .select('id, project_id, page, name, filters, sort_key, sort_desc, locked, position')
        .order('position')
    ),
    every(
      () =>
        supabase
          .from('member_settings')
          .select(
            'profile_id, duet_level, duet_answers_in_slack, duet_asks_to_log, email_decisions_to_confirm, email_updates_to_make, email_clashes, email_meeting_invites, email_mentions'
          ),
      'profile_id'
    ),
    every(() =>
      supabase.from('tool_chats').select('id, tool, title, started_at, last_logged_at, reviewed_at')
    ),
    every(() =>
      supabase
        .from('duet_actions')
        .select(
          'id, project_id, owner_id, teammate_id, kind, summary, question, decision_id, thread_id, touches_decision_id, save_as, saved_decision_id, sure, where_said, answer, answered_at, happened_at, draft, draft_from'
        )
        .order('happened_at')
    )
  ])
  for (const r of q) fail(r.error)
  const [
    workspaces,
    workspaceMembers,
    myInvites,
    invites,
    profiles,
    projects,
    members,
    threads,
    hiddenThreads,
    decisions,
    decisionVersions,
    sources,
    options,
    replies,
    links,
    deciders,
    reach,
    clashes,
    clashViews,
    knots,
    knotAssignees,
    knotComments,
    knotLinks,
    artifacts,
    artifactVersions,
    artifactSources,
    meetings,
    attendees,
    milestones,
    notices,
    noticeArtifacts,
    skipped,
    activity,
    summaries,
    contextDocs,
    savedViews,
    settings,
    toolChats,
    duetActions
  ] = q
  // Kept for Today's look at what AI tools logged since this load (toolChatNews, below).
  loadedToolNews = toolNews(toolChats.data ?? [])
  return {
    aiCredits: await creditsRead,
    workspaces: workspaces.data ?? [],
    workspaceMembers: workspaceMembers.data ?? [],
    myInvites: myInvites.data ?? [],
    invites: invites.data ?? [],
    profiles: profiles.data ?? [],
    projects: projects.data ?? [],
    members: members.data ?? [],
    threads: threads.data ?? [],
    hiddenThreads: hiddenThreads.data ?? [],
    decisions: decisions.data ?? [],
    decisionVersions: decisionVersions.data ?? [],
    sources: sources.data ?? [],
    options: options.data ?? [],
    replies: replies.data ?? [],
    links: links.data ?? [],
    deciders: deciders.data ?? [],
    reach: reach.data ?? [],
    clashes: clashes.data ?? [],
    clashViews: clashViews.data ?? [],
    knots: knots.data ?? [],
    knotAssignees: knotAssignees.data ?? [],
    knotComments: knotComments.data ?? [],
    knotLinks: knotLinks.data ?? [],
    artifacts: artifacts.data ?? [],
    artifactVersions: artifactVersions.data ?? [],
    artifactSources: artifactSources.data ?? [],
    meetings: meetings.data ?? [],
    attendees: attendees.data ?? [],
    milestones: milestones.data ?? [],
    notices: notices.data ?? [],
    noticeArtifacts: noticeArtifacts.data ?? [],
    skipped: skipped.data ?? [],
    activity: activity.data ?? [],
    work: await workRead,
    drive: await driveRead,
    summaries: summaries.data ?? [],
    contextDocs: contextDocs.data ?? [],
    savedViews: savedViews.data ?? [],
    settings: settings.data ?? [],
    toolChats: toolChats.data ?? [],
    duetActions: duetActions.data ?? []
  }
}

export type WorkspaceRows = Awaited<ReturnType<typeof loadWorkspaceRows>>

// When you last worked in each of your projects (only your own rows come back), for Active projects. A workspace
// still opens without it: its projects just show as inactive until it can be read.
const ACTIVITY_COLUMNS =
  'id, project_id, profile_id, thread_id, artifact_id, doing, tool, tool_doing, state, started_at, updated_at, live_until'

/** Who's on what again, without loading the rest: AI tools say what they're on while the app sits open
 * (Keller, Dec 7). Null when it can't be read, so the last list stays. */
export async function loadActivity() {
  const { data, error } = await every(() => supabase.from('activity').select(ACTIVITY_COLUMNS))
  return error ? null : data
}

export async function loadWork() {
  const { data, error } = await every(
    () => supabase.from('project_work').select('project_id, last_at, tool'),
    'project_id',
    'profile_id'
  )
  return error || !data ? [] : data
}

// How much of this month's AI credits each of your workspaces has used (my_ai_credits), or null when
// it can't be read. A workspace still opens without it, and its AI goes on as if there were room: the
// duet function checks the credits again before every call.
export async function loadAiCredits() {
  const { data, error } = await supabase.rpc('my_ai_credits')
  if (error) {
    console.warn('The AI credits could not be read.', error)
    return null
  }
  return data ?? []
}

// Links to private files (profile photos, project covers) that work for an hour.
// A link is kept and given out again for most of its hour, so a picture keeps the same address between loads and
// the browser shows it from its cache instead of downloading it again (Keller, Dec 2). A changed picture is a new
// path, so it gets its own link.
const LINK_S = 3600
const REUSE_MS = (LINK_S - 600) * 1000
const kept = new Map<string, { url: string; at: number }>()
export async function signedLinks(
  bucket: string,
  paths: string[]
): Promise<Record<string, string>> {
  if (!paths.length) return {}
  const links: Record<string, string> = {}
  const now = Date.now()
  const missing = [...new Set(paths)].filter((path) => {
    const k = kept.get(`${bucket}/${path}`)
    if (k && now - k.at < REUSE_MS) links[path] = k.url
    return !links[path]
  })
  if (!missing.length) return links
  const { data, error } = await supabase.storage.from(bucket).createSignedUrls(missing, LINK_S)
  fail(error)
  for (const item of data ?? [])
    if (item.path && item.signedUrl) {
      links[item.path] = item.signedUrl
      kept.set(`${bucket}/${item.path}`, { url: item.signedUrl, at: now })
    }
  return links
}

// What each picture store takes (supabase/migrations: the avatars and project-covers stores
// refuse anything else). Checking before the upload saves the wait and says it in plain words.
const PICTURES = {
  avatars: { types: ['image/png', 'image/jpeg', 'image/webp', 'image/gif'], megabytes: 5 },
  'project-covers': { types: ['image/png', 'image/jpeg', 'image/webp'], megabytes: 10 }
} as const
type PictureStore = keyof typeof PICTURES

// The `accept` of a file field for a store, so the file picker only offers what it takes.
export const pictureTypes = (store: PictureStore): string => PICTURES[store].types.join(',')

const TYPE_NAMES: Record<string, string> = {
  'image/png': 'PNG',
  'image/jpeg': 'JPEG',
  'image/webp': 'WebP',
  'image/gif': 'GIF'
}
// The kinds of picture a store takes, as people say them: "PNG, JPEG or WebP".
function pictureKinds(store: PictureStore): string {
  const names = PICTURES[store].types.map((t) => TYPE_NAMES[t])
  return `${names.slice(0, -1).join(', ')} or ${names[names.length - 1]}`
}

// Why a picked file can't go in a store, or null when it can.
export function pictureProblem(store: PictureStore, file: File): string | null {
  const { types, megabytes } = PICTURES[store]
  if (!(types as readonly string[]).includes(file.type))
    return `Whyspace can’t use that file. Pick a ${pictureKinds(store)}.`
  if (file.size > megabytes * 1024 * 1024)
    return `That picture is over ${megabytes} MB. Pick a smaller one.`
  return null
}

// Puts a picture in a store under its owner's folder and gives back its path.
async function storePicture(store: PictureStore, folder: string, file: File): Promise<string> {
  const problem = pictureProblem(store, file)
  if (problem) throw new Error(problem)
  const path = `${folder}/${Date.now()}-${file.name.replace(/[^\w.-]+/g, '-')}`
  const { error } = await supabase.storage
    .from(store)
    .upload(path, file, { contentType: file.type })
  fail(error)
  return path
}

// Takes a picture nothing points at any more out of its store. The change it follows has
// already been saved, so if this doesn't work the file just stays behind, unseen.
async function dropPicture(store: PictureStore, path: string | null | undefined): Promise<void> {
  if (!path) return
  await supabase.storage
    .from(store)
    .remove([path])
    .catch(() => undefined)
}

// ---- Decisions ----------------------------------------------------------------

// Whyspace checks a decision for clashes each time it's made, decided, reworded or restored. The
// saves below say which one; lib/clash-check.ts listens and runs the check in the background.
let decisionSaved: (id: string) => void = () => undefined
export const onDecisionSaved = (listener: (id: string) => void): void => {
  decisionSaved = listener
}

export type NewDecision = {
  projectId: string
  threadId: string | null
  title: string
  why: string
  state: DecisionState
  // The earlier decision it changes, like the one you withdrew to settle a clash.
  replacesId?: string | null
  // An earlier decision it builds on.
  followsId?: string | null
  // Where it was said, like the chat it was settled in.
  source?: { label: string; quote?: string; chatMessageId?: string }
  // Others who decided it with you.
  deciders?: string[]
}

// Logs a decision as the signed-in person (the database fills in the author).
export async function logDecision(input: NewDecision): Promise<string> {
  const { data, error } = await supabase
    .from('decisions')
    .insert({
      project_id: input.projectId,
      thread_id: input.threadId,
      title: input.title.trim(),
      why: input.why.trim() || null,
      state: input.state,
      ...(input.replacesId && { replaces_id: input.replacesId })
    })
    .select('id')
    .single()
  fail(error)
  const id = data!.id
  if (input.deciders?.length) {
    const { error: decided } = await supabase.from('decision_deciders').insert(
      input.deciders.map((profile_id) => ({
        decision_id: id,
        project_id: input.projectId,
        profile_id
      }))
    )
    fail(decided)
  }
  if (input.followsId) {
    const { error: linked } = await supabase
      .from('decision_links')
      .insert({ project_id: input.projectId, decision_id: id, follows_id: input.followsId })
    fail(linked)
  }
  if (input.source) {
    const { error: sourced } = await supabase.from('decision_sources').insert({
      decision_id: id,
      kind: 'chat',
      label: input.source.label,
      quote: input.source.quote?.trim() || null,
      chat_message_id: input.source.chatMessageId ?? null
    })
    fail(sourced)
  }
  // An open question isn't a decision yet. It's checked once it's decided.
  if (input.state !== 'open') decisionSaved(id)
  return id
}

// An open question decided: your answer becomes its title, with your why when you give one, in one save.
// Anyone in its project can decide it, and the database keeps the question as the version before. Whoever
// asked your Duet something it answers hears it.
export async function decideQuestion(id: string, answer: string, why?: string): Promise<void> {
  const { data, error } = await supabase
    .from('decisions')
    .update({
      title: answer.trim(),
      state: 'confirmed',
      ...(why?.trim() ? { why: why.trim() } : {})
    })
    .eq('id', id)
    .select('id')
  fail(error)
  if (!data?.length) throw new Error(NOT_IN_YOUR_PROJECTS)
  decisionSaved(id)
  await tellAskers(id)
}

const NOT_IN_YOUR_PROJECTS = 'That decision isn’t in your projects anymore.'

// Teammates who asked your Duet something an open question would answer hear it once it's decided:
// your Duet replies under their question, in the chat they asked in. A question asked outside
// Whyspace has no chat here, and someone who left the project since they asked hears nothing more
// from it. Until the Duet runs on its own, the app writes this reply for it.
async function tellAskers(decisionId: string): Promise<void> {
  const waiting = await supabase
    .from('duet_actions')
    .select('id, project_id, teammate_id')
    .eq('kind', 'asked')
    .eq('decision_id', decisionId)
    .is('answer', null)
  fail(waiting.error)
  const askers = [...new Set((waiting.data ?? []).flatMap((a) => a.teammate_id ?? []))]
  if (!askers.length) return
  const here = await supabase
    .from('project_members')
    .select('project_id, profile_id')
    .in('project_id', [...new Set((waiting.data ?? []).map((a) => a.project_id))])
    .in('profile_id', askers)
  fail(here.error)
  const stayed = new Set((here.data ?? []).map((m) => `${m.project_id} ${m.profile_id}`))
  const asks = (waiting.data ?? [])
    .filter((a) => stayed.has(`${a.project_id} ${a.teammate_id}`))
    .map((a) => a.id)
  if (!asks.length) return
  const [decision, asked] = await Promise.all([
    supabase.from('decisions').select('id, title, state').eq('id', decisionId),
    supabase.from('chat_messages').select('id, chat_id').in('duet_action_id', asks)
  ])
  fail(decision.error)
  fail(asked.error)
  const d = decision.data?.[0]
  const questions = asked.data ?? []
  if (!d || d.state === 'open' || !questions.length) return
  const told = await supabase
    .from('chat_messages')
    .select('reply_to_id')
    .eq('answered_from_id', decisionId)
    .in(
      'reply_to_id',
      questions.map((q) => q.id)
    )
  fail(told.error)
  const done = new Set((told.data ?? []).map((m) => m.reply_to_id))
  for (const q of questions) {
    if (done.has(q.id)) continue
    await sendChatMessage({
      chatId: q.chat_id,
      body: sentence(d.title),
      byDuet: true,
      replyToId: q.id,
      answeredFromId: decisionId,
      sure: 'sure',
      cards: [decisionId]
    })
  }
}

// Changes what a decision says, as you, from the version you started from (basedOn). Anyone in its
// project can. If someone saved a newer version since, it's turned away with code PT409 and a
// sentence that says so, so nobody saves over a change they haven't seen. The database keeps every
// version, and a fix you make within ten minutes of your own last one folds into it.
export async function editDecision(
  id: string,
  title: string,
  why: string,
  basedOn: number
): Promise<void> {
  const { error } = await supabase.rpc('edit_decision', {
    p_decision_id: id,
    p_title: title,
    p_why: why,
    p_based_on: basedOn
  })
  fail(error)
  // New words can clash, or clear a clash.
  decisionSaved(id)
}

// Brings back an earlier version of a decision as its newest, from the version you were looking at
// (basedOn). It's turned away the same way when someone changed it since.
export async function restoreDecisionVersion(
  id: string,
  number: number,
  basedOn: number
): Promise<void> {
  const { error } = await supabase.rpc('restore_decision_version', {
    p_decision_id: id,
    p_number: number,
    p_based_on: basedOn
  })
  fail(error)
  decisionSaved(id)
}

// Archives a decision: it leaves every list, your Duet's answers and AI tools' searches until someone
// restores it. Anyone in its project can, and it tells nobody. The database notes who did it and when.
export async function archiveDecision(id: string): Promise<void> {
  const { data, error } = await supabase
    .from('decisions')
    .update({ withdrawn_at: new Date().toISOString() })
    .eq('id', id)
    .select('id')
  fail(error)
  if (!data?.length) throw new Error(NOT_IN_YOUR_PROJECTS)
}

export async function restoreDecision(id: string): Promise<void> {
  const { data, error } = await supabase
    .from('decisions')
    .update({ withdrawn_at: null })
    .eq('id', id)
    .select('id')
  fail(error)
  if (!data?.length) throw new Error(NOT_IN_YOUR_PROJECTS)
  decisionSaved(id)
}

export async function addDecisionReply(decisionId: string, body: string): Promise<void> {
  const { error } = await supabase
    .from('decision_replies')
    .insert({ decision_id: decisionId, body: body.trim() })
  fail(error)
}

// How a clash was settled: take theirs (yours is withdrawn), keep yours, or settled together.
export async function answerClash(
  clashId: string,
  answer: ClashAnswer,
  note?: string
): Promise<void> {
  const { error } = await supabase.rpc('answer_clash', {
    p_clash_id: clashId,
    p_answer: answer,
    ...(note ? { p_note: note } : {})
  })
  fail(error)
}

// "Not a clash": either of the two people closes it for both. Whyspace counts it as a wrong
// alarm, and doesn't raise the pair again unless one of the two decisions changes.
export async function dismissClash(clashId: string): Promise<void> {
  const { error } = await supabase.rpc('dismiss_clash', { p_clash_id: clashId })
  fail(error)
}

// You've seen a clash's card, so the overlay doesn't show it again. With `done`, you're done
// with the card ("Got it") and it leaves Needs you.
export async function seeClash(clashId: string, done = false): Promise<void> {
  const { error } = await supabase.rpc('see_clash', { p_clash_id: clashId, p_done: done })
  fail(error)
}

// "Ask them why" and "Talk with them": your DM with the other person, where your Duet brings
// you both in with the two decisions. Returns the chat.
export async function talkAboutClash(clashId: string): Promise<string> {
  const { data, error } = await supabase.rpc('talk_about_clash', { p_clash_id: clashId })
  fail(error)
  return data!
}

// What Whyspace's clash check says about one decision (supabase/functions/duet/clash).
// clear: it goes against nothing. off: the workspace's owner switched AI off. failed: it
// couldn't finish, and the next save tries again.
export type ClashCheck =
  | { check: 'clear' | 'off' | 'failed' }
  | {
      check: 'clash'
      // True the first time Whyspace finds it.
      fresh: boolean
      clash: {
        id: string
        why: string
        with: { id: string; title: string; by?: string }
        same_person: boolean
      }
    }

// Asks Whyspace to check a decision against every decided one in its project. It never
// throws: a check that can't run blocks nothing.
export async function checkClash(decisionId: string): Promise<ClashCheck> {
  try {
    return await callFunction<ClashCheck>('duet', { job: 'clash', decision_id: decisionId })
  } catch {
    return { check: 'failed' }
  }
}

// A clash found before clashes had a short question gets one (supabase/functions/duet/clash/question.ts,
// Keller, Dec 9: "Let's apply it everywhere"). True when one was written and saved. It never throws.
export async function askClashQuestion(clashId: string): Promise<boolean> {
  try {
    const said = await callFunction<{ question?: unknown }>('duet', {
      job: 'clash',
      question_for: clashId
    })
    return typeof said?.question === 'string' && !!said.question
  } catch {
    return false
  }
}

// Latest updates on a project's Home (supabase/functions/duet/updates): your Duet's one or two
// sentences on what changed there since `since`. Null when AI is off for the workspace or the
// sentences couldn't be written, so the card writes its own plain one. It's only asked when this
// computer saw changes, so a "nothing changed" answer means the two disagree, and the card's
// own sentence says what it shows. It never throws.
export async function summarizeUpdates(projectId: string, since: string): Promise<string | null> {
  try {
    const said = await callFunction<{ text?: unknown; quiet?: unknown }>('duet', {
      job: 'updates',
      project_id: projectId,
      since
    })
    if (said?.quiet === true) return null
    return typeof said?.text === 'string' && said.text.trim() ? said.text.trim() : null
  } catch {
    return null
  }
}

// Your Duet in chats (supabase/functions/duet/reply): right after you send a message in a DM, or in
// a group with one @name in it, the other person's Duet looks at it a few seconds later. If they
// haven't seen it by then and it asks them something about the work, it answers from their
// decisions, drafts a reply for them, or passes it on, by their setting. What it says arrives in
// the chat like any message. It never throws: a Duet that can't look leaves the question to them.
export async function askForReply(messageId: string): Promise<void> {
  try {
    await callFunction('duet', { job: 'reply', message_id: messageId })
  } catch {
    // The person answers it themselves.
  }
}

// Your Bobbin logs decisions from chats (supabase/functions/duet/log). Right after you send a message,
// your Bobbin looks at it. With @Bobbin in it, you asked: it logs what was decided right away, in your
// name, or the open question when nothing was, and its card shows under your message. When it can't
// tell the project, it asks you which one. Without @Bobbin, it asks under your message, only for you,
// whether to log the decision it says you made (your setting in Settings › Bobbin). The why comes only
// from what was said.
export type LogAsk = ChatRows['asks'][number]
export type LogAnswer =
  | { log: 'logged'; decision_id: string; decided: boolean }
  // It asks you: whether to log it, or which project.
  | { log: 'asked'; ask: LogAsk }
  // Nothing to log in it, or nothing more: it asks your Bobbin something else, nothing was decided,
  // or it was looked at already.
  | { log: 'quiet' | 'nothing' | 'skip' }
  // Nothing usable came back, or Whyspace's AI couldn't be reached, so it can be tried again.
  | { log: 'failed' }
  // The owner turned AI off for the workspace.
  | { log: 'off' }
export async function logFromChat(messageId: string): Promise<LogAnswer> {
  try {
    const answer = await callFunction<LogAnswer>('duet', { job: 'log', message_id: messageId })
    if (answer.log === 'logged' && answer.decided) decisionSaved(answer.decision_id)
    return answer
  } catch (e) {
    if (e instanceof Refused && e.status === 403) return { log: 'off' }
    // Not a message of yours anymore, like one you just deleted.
    if (isGone(e)) return { log: 'skip' }
    return { log: 'failed' }
  }
}

// Log it: the decision your Bobbin asked you about, with the words, project and thread you chose,
// from your message. Resolves to the decision's id.
export async function logDecisionAsk(
  ask: Pick<LogAsk, 'id' | 'decided'>,
  input: { title: string; why: string; projectId: string; threadId: string | null }
): Promise<string> {
  const { data, error } = await supabase.rpc('log_decision_ask', {
    p_ask_id: ask.id,
    p_title: input.title.trim(),
    p_why: input.why.trim(),
    p_project_id: input.projectId,
    ...(input.threadId && { p_thread_id: input.threadId })
  })
  fail(error)
  if (ask.decided) decisionSaved(data!)
  return data!
}

// Not a decision, or Undo: your answer to what your Bobbin asked you.
export async function answerLogAsk(id: string, answer: 'dismissed' | null): Promise<void> {
  const { data, error } = await supabase
    .from('duet_log_asks')
    .update({ answer })
    .eq('id', id)
    .select('id')
  fail(error)
  if (!data?.length) throw new Error('That isn’t yours to answer anymore.')
}

// ---- Docs that fall behind a decision -----------------------------------------
// Docs follow decisions (Keller, Dec 8): after a decision is decided or changed, Whyspace reads it against
// its project's docs kept in Whyspace (supabase/functions/duet/docs). A doc that talks about it reaches it,
// and one that still says what it changed is out of date (decision_artifacts.out_of_date, "Still says $12 a
// month"). Update with Bobbin makes that doc follow its decisions as its next version (duet/fix-doc).

export type DocsDue = { decision: string; project: string; changedAt: string; heldUntil?: string }

/** The decisions Whyspace should read against the docs, in the workspace that's showing, oldest change
 *  first. Null where the database can't say yet (its migration hasn't run). */
export async function docsBehind(workspaceId: string): Promise<DocsDue[] | null> {
  const { data, error } = await supabase.rpc('docs_behind', { p_workspace_id: workspaceId })
  if (error) {
    if (error.code === 'PGRST202' || error.code === '42883') return null
    fail(error)
  }
  return (data ?? []).map((r) => ({
    decision: r.decision_id,
    project: r.project_id,
    changedAt: r.changed_at,
    heldUntil: r.held_until ?? undefined
  }))
}

// What one read said. busy: another app is reading it. fresh: these words were read already. gone: it's
// no longer a decision that stands. changed: its words changed during the read, so it's read again. off: AI
// is off or the credits are used. missing: the duet function here can't read docs yet. failed: try later.
export type DocCheck =
  | { checked: true; reaches: number; outOfDate: number }
  | { checked: false; why: 'busy' | 'fresh' | 'gone' | 'changed' | 'off' | 'missing' | 'failed' }

/** Asks Whyspace to read one decision against its project's docs. It never throws. */
export async function checkDocs(decisionId: string): Promise<DocCheck> {
  try {
    const said = await callFunction<{
      checked?: boolean
      reaches?: number
      out_of_date?: number
      why?: string
    }>('duet', { job: 'docs', decision_id: decisionId })
    if (said?.checked)
      return { checked: true, reaches: said.reaches ?? 0, outOfDate: said.out_of_date ?? 0 }
    const why = said?.why
    return {
      checked: false,
      why: why === 'busy' || why === 'fresh' || why === 'gone' || why === 'changed' ? why : 'failed'
    }
  } catch (e) {
    if (e instanceof Refused && e.status === 403) return { checked: false, why: 'off' }
    if (e instanceof Refused && e.status === 400 && /unknown job/i.test(e.message))
      return { checked: false, why: 'missing' }
    if (isGone(e)) return { checked: false, why: 'gone' }
    return { checked: false, why: 'failed' }
  }
}

/** Update with Bobbin: your Bobbin makes a doc kept in Whyspace follow the decisions it was found out of
 *  date with, and saves that as its next version, in your name through your Bobbin. Resolves to that
 *  version's number, or null when the doc already followed them. Throws the sentence to show otherwise,
 *  like when someone saved a newer version meanwhile. */
export async function fixDoc(artifactId: string): Promise<number | null> {
  const said = await callFunction<{ fixed?: boolean; number?: number }>('duet', {
    job: 'fix-doc',
    artifact_id: artifactId
  })
  return said?.fixed && typeof said.number === 'number' ? said.number : null
}

/** Undo on Update with Bobbin: the doc's words from before it, as its next version, and the card back.
 *  Throws when someone saved a version since, since then there's nothing to take back. */
export async function undoDocFix(artifactId: string, number: number): Promise<number> {
  const { data, error } = await supabase.rpc('undo_doc_fix', {
    p_artifact_id: artifactId,
    p_number: number
  })
  fail(error)
  if (data == null) throw new Error('Someone changed the doc since, so it can’t go back.')
  return data
}

export type DryDocs =
  | {
      // Counted from 1, as the test sent them.
      found: { doc: number; reaches: boolean; stillSays: string }[]
      version: string
    }
  | { failed: string; version?: string }

/** The testing page: one made-up decision read against made-up docs through the real docs job, saving
 *  nothing. */
export async function dryDocs(input: {
  workspaceId: string
  test: {
    decision: { title: string; why?: string; thread?: string; was?: string }
    docs: { name: string; body: string }[]
  }
}): Promise<DryDocs> {
  try {
    const said = await callFunction<{
      found?: { doc: number; reaches: boolean; still_says: string }[]
      version?: string
    }>('duet', { job: 'docs', dry: true, workspace_id: input.workspaceId, test: input.test })
    return {
      found: (said?.found ?? []).map((f) => ({
        doc: f.doc,
        reaches: f.reaches,
        stillSays: f.still_says
      })),
      version: said?.version ?? ''
    }
  } catch (e) {
    if (isGone(e)) return { failed: 'The duet function isn’t deployed here yet.' }
    return { failed: errorText(e) }
  }
}

/** The testing page: Update with Bobbin on a made-up doc through the real fix-doc job, saving nothing. `text` is
 *  the doc after Bobbin's edits, or null when they didn't fit it. */
export async function dryFixDoc(input: {
  workspaceId: string
  test: {
    name: string
    body: string
    decisions: { title: string; why?: string; was?: string; still_says: string }[]
  }
}): Promise<{ text: string | null; version: string } | { failed: string }> {
  try {
    const said = await callFunction<{ text?: string | null; version?: string }>('duet', {
      job: 'fix-doc',
      dry: true,
      workspace_id: input.workspaceId,
      test: input.test
    })
    return { text: typeof said?.text === 'string' ? said.text : null, version: said?.version ?? '' }
  } catch (e) {
    if (isGone(e)) return { failed: 'The duet function isn’t deployed here yet.' }
    return { failed: errorText(e) }
  }
}

// ---- Granola ------------------------------------------------------------------
// Your Bobbin reads your Granola meetings (Keller, Dec 7). You connect Granola in Settings ›
// Connectors: the granola Edge Function signs in there for you and keeps that sign-in, which the app
// never sees. While Whyspace is open, the duet function's meetings job reads your new meetings and
// puts what was decided in each on one card in Needs you, only for you (meeting_asks). Nothing is
// logged until you say.

export type GranolaLink = {
  account: string | null
  connectedAt: string
  broken: boolean
  read: number
}

/** Your Granola connection, or null when you haven't connected. */
export async function myGranola(): Promise<GranolaLink | null> {
  const { data, error } = await supabase.rpc('my_granola')
  fail(error)
  const d = data as {
    account?: string | null
    connected_at?: string
    broken?: boolean
    read?: number
  } | null
  if (!d?.connected_at) return null
  return {
    account: d.account ?? null,
    connectedAt: d.connected_at,
    broken: !!d.broken,
    read: d.read ?? 0
  }
}

/** Granola's page to sign in and allow Whyspace. It comes back to app.whyspace.app/granola. */
export async function startGranola(back: string): Promise<string> {
  const { url } = await callFunction<{ url: string }>('granola', { action: 'start', back })
  return url
}

export type GranolaFinish = {
  result: 'connected' | 'wrong' | 'expired'
  account?: string | null
  back?: string
}

export function finishGranola(input: { code: string; state: string }): Promise<GranolaFinish> {
  return callFunction<GranolaFinish>('granola', {
    action: 'finish',
    code: input.code,
    state: input.state
  })
}

export async function disconnectGranola(): Promise<void> {
  const { error } = await supabase.rpc('disconnect_granola')
  fail(error)
}

export type MeetingLook =
  | { meetings: 'read'; read: number; asks: number; waiting: number }
  | { meetings: 'skip'; why: string }
  // AI is off, the credits are used, or the look failed: try again at the next one.
  | { meetings: 'off' | 'failed' }

/** Asks your Bobbin to look at your new meetings, for the workspace that's showing. */
export async function lookAtMeetings(workspaceId: string): Promise<MeetingLook> {
  try {
    return await callFunction<MeetingLook>('duet', { job: 'meetings', workspace_id: workspaceId })
  } catch (e) {
    if (e instanceof Refused && e.status === 403) return { meetings: 'off' }
    return { meetings: 'failed' }
  }
}

export type DryMeetings =
  | {
      meetings: 'read'
      // Counted from 1, as the test sent them. 0: no project (or thread), so the person picks.
      decisions: { title: string; why: string; project: number; thread: number }[]
      version: string
    }
  | { meetings: 'failed'; reason?: string; version?: string }
  | { meetings: 'off'; version?: string }

/** The testing page: one made-up meeting through the real meetings job, saving nothing. */
export async function dryMeetings(input: {
  workspaceId: string
  test: {
    person: string
    title: string
    people: string[]
    summary: string
    notes?: string
    projects: { name: string; threads: string[] }[]
  }
}): Promise<DryMeetings> {
  try {
    return await callFunction<DryMeetings>('duet', {
      job: 'meetings',
      dry: true,
      workspace_id: input.workspaceId,
      test: input.test
    })
  } catch (e) {
    if (isGone(e)) throw new Error('The duet function isn’t deployed here yet.', { cause: e })
    throw e
  }
}

export type MeetingAskRow = Pick<
  Tables<'meeting_asks'>,
  | 'id'
  | 'workspace_id'
  | 'meeting_id'
  | 'meeting_title'
  | 'meeting_at'
  | 'people'
  | 'position'
  | 'project_id'
  | 'thread_id'
  | 'title'
  | 'why'
  | 'created_at'
>

/** The decisions from your meetings still waiting for you, in every workspace. */
export async function loadMeetingAsks(): Promise<MeetingAskRow[]> {
  const { data, error } = await supabase
    .from('meeting_asks')
    .select(
      'id, workspace_id, meeting_id, meeting_title, meeting_at, people, position, project_id, thread_id, title, why, created_at'
    )
    .is('answer', null)
    .order('meeting_at', { ascending: true, nullsFirst: true })
    .order('position')
  fail(error)
  return data ?? []
}

// Log it: one decision from a meeting, with the words, project and thread you chose. Resolves to the
// decision's id.
export async function logMeetingAsk(
  id: string,
  input: { title: string; why: string; projectId: string; threadId: string | null }
): Promise<string> {
  const { data, error } = await supabase.rpc('log_meeting_ask', {
    p_ask_id: id,
    p_title: input.title.trim(),
    p_why: input.why.trim(),
    p_project_id: input.projectId,
    ...(input.threadId && { p_thread_id: input.threadId })
  })
  fail(error)
  decisionSaved(data!)
  return data!
}

// Not a decision, or Undo.
export async function answerMeetingAsk(id: string, answer: 'dismissed' | null): Promise<void> {
  const { data, error } = await supabase
    .from('meeting_asks')
    .update({ answer })
    .eq('id', id)
    .select('id')
  fail(error)
  if (!data?.length) throw new Error('That isn’t yours to answer anymore.')
}

// One made-up chat, read by the same reads and saved nowhere (the testing page).
export type DryReply =
  // The workspace's owner switched AI off.
  | { reply: 'off' }
  | {
      reply: 'answered' | 'drafted' | 'passed' | 'quiet' | 'failed'
      // What it wrote, how sure it was, and the decisions it used, counted from 1, the one it
      // leaned on first.
      text?: string
      sure?: 'sure' | 'fairly' | 'unsure'
      from?: number
      decisions?: number[]
      // What was asked or told, as a clause, and the project it's about, counted from 1.
      about?: string
      project?: number
      // The decisions the first read listed, and what it made of the message.
      listed: number[]
      read: {
        kind: 'work' | 'other'
        answers: number[]
        sure: 'sure' | 'fairly' | 'unsure' | 'none'
        about: string
        project: number
      } | null
      reason?: string
      versions?: { read: string; write: string }
    }
// One made-up chat, read by the log job's reads and saved nowhere (the testing page).
export type DryLog =
  // The workspace's owner switched AI off.
  | { log: 'off' }
  | {
      log: 'found' | 'quiet' | 'nothing' | 'failed'
      // What it found: a decision or an open question, its words, where it goes (counted from 1,
      // the thread within its project; 0 when it can't tell) and who decided it with the person.
      decided?: boolean
      title?: string
      why?: string
      project?: number
      thread?: number
      by?: number[]
      read: {
        asks: boolean
        kind: 'decided' | 'open' | 'none'
        sure: 'sure' | 'fairly' | 'unsure'
        by: number[]
      } | null
      // What the writer said about where it goes ("2.1" is the first thread of the second project),
      // and where it went.
      where?: {
        about: string
        fits: string[]
        project: number
        thread: number
        place: { project: number; thread: number }
      }
      reason?: string
      versions?: { read: string; write: string }
    }
export async function dryLog(input: {
  workspaceId: string
  test: {
    // Told: the person's own chat with their Bobbin (`own`), on its page.
    mode: 'asked' | 'noticed' | 'told'
    kind: 'dm' | 'group' | 'own'
    person: string
    people: string[]
    message: string
    before?: { who: string; duet?: boolean; body: string }[]
    projects: { name: string; linked?: boolean; threads: { name: string; linked?: boolean }[] }[]
  }
}): Promise<DryLog> {
  try {
    return await callFunction<DryLog>('duet', {
      job: 'log',
      dry: true,
      workspace_id: input.workspaceId,
      test: input.test
    })
  } catch (e) {
    // The function itself isn't on this Supabase project.
    if (isGone(e)) throw new Error('The duet function isn’t deployed here yet.', { cause: e })
    throw e
  }
}

export async function dryReply(input: {
  workspaceId: string
  test: {
    kind: 'dm' | 'group'
    owner: string
    asker: string
    people?: string[]
    level: 'answer' | 'draft'
    message: string
    quote?: { who: string; duet?: boolean; body: string }
    before?: { who: string; duet?: boolean; body: string }[]
    decisions: { title: string; why?: string; by?: string; project?: string; thread?: string }[]
    projects?: { name: string; linked?: boolean }[]
  }
}): Promise<DryReply> {
  try {
    return await callFunction<DryReply>('duet', {
      job: 'reply',
      dry: true,
      workspace_id: input.workspaceId,
      test: input.test
    })
  } catch (e) {
    // The function itself isn't on this Supabase project.
    if (isGone(e)) throw new Error('The duet function isn’t deployed here yet.', { cause: e })
    throw e
  }
}

// One made-up pair, read by the same two reads and saved nowhere (the testing page).
export type DryClash =
  // The workspace's owner switched AI off.
  | { check: 'off' }
  | {
      check: 'clear' | 'clash' | 'failed'
      // The number of the decided one it goes against, counted from 1.
      with?: number
      question?: string
      why?: string
      // The ones the first read passed on.
      listed: number[]
      reason?: string
      // What the judge made of them before it decided, in its own words.
      basis?: string
    }
export async function dryClash(input: {
  workspaceId: string
  // `replaces`: the decision it replaces on purpose, which is left out of `standing`.
  decision: {
    title: string
    why?: string
    thread?: string
    replaces?: { title: string; why?: string }
  }
  standing: { title: string; why?: string; thread?: string }[]
}): Promise<DryClash> {
  try {
    return await callFunction<DryClash>('duet', {
      job: 'clash',
      dry: true,
      workspace_id: input.workspaceId,
      decision: input.decision,
      standing: input.standing
    })
  } catch (e) {
    // The function itself isn't on this Supabase project.
    if (isGone(e)) throw new Error('The duet function isn’t deployed here yet.', { cause: e })
    throw e
  }
}

// ---- Google Drive ------------------------------------------------------------
// Google Drive files in Whyspace (Keller, Dec 8 and 11). Each person connects their own Google Drive in
// Settings › Connectors, and Google opens to Whyspace only the files they pick in Google's own picker
// (drive.file). Each picked file becomes an artifact that links to it, with a copy of its words that
// Whyspace reads again when it changes, so the team reads it here and their Bobbin answers from it. The
// drive Edge Function keeps everyone's Google sign-in, which the app never sees; Google's picker runs on
// its own page (screens/drive-pick.tsx) with a one-time code.

export type DriveLink = {
  account: string | null
  connectedAt: string
  broken: boolean
  added: number
}

/** Your Google Drive connection, or null when you haven't connected. */
export async function myDrive(): Promise<DriveLink | null> {
  const { data, error } = await supabase.rpc('my_drive')
  fail(error)
  const d = data as {
    account?: string | null
    connected_at?: string
    broken?: boolean
    added?: number
  } | null
  if (!d?.connected_at) return null
  return {
    account: d.account ?? null,
    connectedAt: d.connected_at,
    broken: !!d.broken,
    added: d.added ?? 0
  }
}

/** Google's page to choose an account and allow Whyspace. It comes back to app.whyspace.app/drive. */
export async function startDrive(back: string): Promise<string> {
  const { url } = await callFunction<{ url: string }>('drive', { action: 'start', back })
  return url
}

export type DriveFinish = {
  // no_drive: they left Google Drive unticked on Google's page.
  result: 'connected' | 'wrong' | 'expired' | 'no_drive'
  account?: string | null
  back?: string
}

export function finishDrive(input: { code: string; state: string }): Promise<DriveFinish> {
  return callFunction<DriveFinish>('drive', {
    action: 'finish',
    code: input.code,
    state: input.state
  })
}

/** Google forgets Whyspace too. Files you added stay as they were last read. */
export async function disconnectDrive(): Promise<void> {
  await callFunction('drive', { action: 'disconnect' })
}

export type DrivePick = { code: string; url: string }

/** Thrown when Drive needs connecting (or connecting again) before you can pick. */
export class DriveNotConnected extends Error {
  constructor(
    message: string,
    readonly why: 'connect' | 'reconnect'
  ) {
    super(message)
  }
}

/**
 * A one-time code for Google's picker, on its own page: to add files to a project (purpose add), or to
 * select a teammate's file once so your Bobbin can change it as you (purpose select).
 */
export async function drivePickCode(input: {
  projectId: string
  threadId?: string | null
  purpose?: 'add' | 'select'
  artifactId?: string | null
  changeId?: string | null
}): Promise<DrivePick> {
  try {
    return await callFunction<DrivePick>('drive', {
      action: 'pick_code',
      project_id: input.projectId,
      thread_id: input.threadId || null,
      purpose: input.purpose ?? 'add',
      artifact_id: input.artifactId ?? null,
      change_id: input.changeId ?? null
    })
  } catch (e) {
    if (e instanceof Refused && e.status === 409)
      throw new DriveNotConnected(e.message, e.why === 'reconnect' ? 'reconnect' : 'connect')
    throw e
  }
}

export type DrivePickResult = {
  done: boolean
  purpose: 'add' | 'select'
  project_id: string
  thread_id?: string
  artifact_id?: string
  change_id?: string
  // The artifacts it added (or found already there), for Undo.
  added?: string[]
}

/** What a pick did, once its page said it's done. */
export function drivePickResult(code: string): Promise<DrivePickResult> {
  return callFunction<DrivePickResult>('drive', { action: 'pick_result', code })
}

export type DriveCheck = { looked: number; read: number; gone: number }

/**
 * Asks Drive about a project's files (or one of them): reads the ones that changed and new ones, marks
 * deleted ones, and finds out what you can do with each. The function asks about each file at most every
 * five minutes, however many people open its project.
 */
export async function checkDrive(projectId: string, artifactId?: string): Promise<DriveCheck> {
  return callFunction<DriveCheck>('drive', {
    action: 'check',
    project_id: projectId,
    artifact_id: artifactId ?? null
  })
}

export type DriveChangeResult =
  | 'made'
  | 'select_once'
  | 'view_only'
  | 'no_access'
  | 'moved'
  | 'gone'
  | 'cant_change'
  | 'failed'
  | 'reconnect'
  | 'dismissed'

/** Make the change: your Bobbin changes the file through your own Google sign-in, so Drive shows you. */
export async function makeDriveChange(
  changeId: string
): Promise<{ result: DriveChangeResult; artifact_id?: string; name?: string }> {
  return callFunction('drive', { action: 'change', change_id: changeId })
}

/** Not now on a change your Bobbin suggested. */
export async function dismissDriveChange(changeId: string): Promise<void> {
  const { error } = await supabase.rpc('dismiss_drive_change', { p_change_id: changeId })
  fail(error)
}

export type DriveChangeRow = Tables<'drive_changes'>

/** The changes your Bobbin suggested to Drive files, for its answers. Empty before the database has them. */
export async function loadDriveChanges(): Promise<DriveChangeRow[]> {
  const { data, error } = await every(() =>
    supabase
      .from('drive_changes')
      .select(
        'id, message_id, artifact_id, project_id, proposed_by, how, passage, body, rows, sheet, summary, state, problem, made_at, created_at'
      )
  )
  if (error) {
    console.warn('Drive changes did not load', error.message)
    return []
  }
  return data ?? []
}

const DRIVE_FILE_COLUMNS =
  'artifact_id, project_id, file_id, mime_type, added_by, modified_at, read_at, checked_at, gone_at, cut, created_at'

/**
 * The Drive files in your projects, and what you can do with each in Drive. A workspace still opens
 * without them (before the database has Drive, or when they can't be read): its files then show as links.
 */
async function loadDriveRows(): Promise<{
  files: Tables<'drive_files'>[]
  access: Tables<'drive_access'>[]
}> {
  const [files, access] = await Promise.all([
    every(() => supabase.from('drive_files').select(DRIVE_FILE_COLUMNS), 'artifact_id'),
    every(
      () =>
        supabase
          .from('drive_access')
          .select('artifact_id, project_id, profile_id, access, exact, checked_at'),
      'artifact_id',
      'profile_id'
    )
  ])
  if (files.error || access.error) return { files: [], access: [] }
  return { files: files.data ?? [], access: access.data ?? [] }
}

// ---- Context docs -------------------------------------------------------------
//
// The short doc for each project and each thread (app/context-card.tsx, in Decisions and artifacts): what the work
// is for, where it stands and what's still open. Whyspace writes it (supabase/functions/duet/context) and anyone in the
// project can edit it. Every version is kept.

// The context docs again, on their own: after Whyspace wrote one, nothing else needs loading (app/context-docs.ts).
export async function loadContextDocs(): Promise<WorkspaceRows['contextDocs']> {
  const { data, error } = await every(() =>
    supabase.from('context_docs').select(CONTEXT_DOC_COLUMNS)
  )
  fail(error)
  return data ?? []
}

// Every version of a context doc, newest first, for its History.
export type ContextVersionRow = Pick<
  Tables<'context_versions'>,
  'id' | 'number' | 'body' | 'by_whyspace' | 'written_by' | 'restored_from' | 'note' | 'written_at'
>
export async function loadContextVersions(docId: string): Promise<ContextVersionRow[]> {
  const { data, error } = await supabase
    .from('context_versions')
    .select('id, number, body, by_whyspace, written_by, restored_from, note, written_at')
    .eq('doc_id', docId)
    .order('number', { ascending: false })
  fail(error)
  return data ?? []
}

// Someone else saved a version of the doc while you were editing, so yours wasn't saved over theirs. Saving it again
// from the newest version keeps yours (Keep mine), and theirs stays in History.
export class NewerContext extends Error {}

// Saves a person's words as the newest version of a thread's context doc, or of a project's (no thread). `basedOn`
// is the version they started from: when another person saved one since, nothing is saved and it throws
// NewerContext. A version Whyspace wrote meanwhile doesn't stop it: the person's words win, and Whyspace adds what
// changed again on its next rewrite. `restoredFrom` brings an older version back as the newest. It answers the new
// version's number, or the newest one's when the words are the same.
export async function saveContext(input: {
  projectId: string
  threadId: string | null
  body: string
  basedOn: number
  restoredFrom?: number
}): Promise<number> {
  const { data, error } = await supabase.rpc('save_context', {
    p_project_id: input.projectId,
    // The project's own doc has no thread. The generated types can't say an argument without a default takes null.
    p_thread_id: input.threadId as string,
    p_body: input.body,
    p_based_on: input.basedOn,
    ...(input.restoredFrom != null && { p_restored_from: input.restoredFrom })
  })
  if (error?.code === 'PT409') throw new NewerContext(error.message)
  fail(error)
  return data!
}

// What Whyspace said when asked to write a context doc: a new version, or why it didn't write one. fresh: the doc
// already covers every change. empty: nothing to write about yet. busy: another rewrite of it is under way. same: it
// kept the doc word for word. edited: someone saved a version while it wrote, and theirs stays. off: the owner turned
// AI off for the workspace. archived: the project or thread is archived. failed: it couldn't write one.
export type ContextRefresh =
  | { written: true; number: number }
  | {
      written: false
      why: 'fresh' | 'empty' | 'busy' | 'same' | 'edited' | 'off' | 'archived' | 'failed'
    }
const REFRESH_WHY = ['fresh', 'empty', 'busy', 'same', 'edited'] as const

// Asks Whyspace to write a thread's context doc, or a project's (no thread), or to write it again now that the work
// changed. It never throws.
export async function refreshContext(
  projectId: string,
  threadId: string | null
): Promise<ContextRefresh> {
  try {
    const said = await callFunction<{ written?: unknown; number?: unknown; why?: unknown }>(
      'duet',
      { job: 'context', project_id: projectId, thread_id: threadId }
    )
    if (said?.written === true && typeof said.number === 'number')
      return { written: true, number: said.number }
    const why = REFRESH_WHY.find((w) => w === said?.why)
    return { written: false, why: why ?? 'failed' }
  } catch (e) {
    if (e instanceof Refused && e.status === 403) return { written: false, why: 'off' }
    if (e instanceof Refused && e.status === 409) return { written: false, why: 'archived' }
    return { written: false, why: 'failed' }
  }
}

// A context doc written from the seed's real decisions, docs and knots, and saved nowhere (the testing page). `doc`
// stands in for the doc as it is now, written by you or by Whyspace, and `since` for the moment it covers, so a check
// can see what a rewrite keeps.
export type DryContext = { text: string; prompt: string; note: string; version: string }
export async function dryContext(input: {
  projectId: string
  threadId: string | null
  doc?: { body: string; byPerson: boolean }
  since?: string
}): Promise<DryContext | { empty: true }> {
  try {
    const said = await callFunction<Partial<DryContext> & { why?: string }>('duet', {
      job: 'context',
      dry: true,
      project_id: input.projectId,
      thread_id: input.threadId,
      ...(input.doc && { doc: { body: input.doc.body, by_person: input.doc.byPerson } }),
      ...(input.since && { since: input.since })
    })
    if (said?.why === 'empty') return { empty: true }
    return {
      text: said?.text ?? '',
      prompt: said?.prompt ?? '',
      note: said?.note ?? '',
      version: said?.version ?? ''
    }
  } catch (e) {
    // The function itself isn't on this Supabase project.
    if (isGone(e)) throw new Error('The duet function isn’t deployed here yet.', { cause: e })
    throw e
  }
}

// ---- Knots --------------------------------------------------------------------

export type KnotPatch = Partial<{
  title: string
  description: string | null
  state: KnotState
  priority: KnotPriority
  assignee_id: string | null
  due_on: string | null
  thread_id: string | null
  tool: string | null
  prompt: string | null
}>

export async function updateKnot(id: string, patch: KnotPatch): Promise<void> {
  const tied =
    patch.state === undefined
      ? {}
      : { tied_at: patch.state === 'tied' ? new Date().toISOString() : null }
  const { error } = await supabase
    .from('knots')
    .update({ ...patch, ...tied })
    .eq('id', id)
  fail(error)
}

export type NewKnot = {
  projectId: string
  threadId: string | null
  title: string
  description?: string
  assigneeId?: string | null
  dueOn?: string | null
  priority?: KnotPriority
  decisionId?: string | null
}

// The database fills in who added it.
export async function addKnot(input: NewKnot): Promise<string> {
  const { data, error } = await supabase
    .from('knots')
    .insert({
      project_id: input.projectId,
      thread_id: input.threadId,
      title: input.title.trim(),
      description: input.description?.trim() || null,
      assignee_id: input.assigneeId ?? null,
      due_on: input.dueOn ?? null,
      priority: input.priority ?? 'none',
      decision_id: input.decisionId ?? null
    })
    .select('id')
    .single()
  fail(error)
  return data!.id
}

// Everyone else on a knot besides the person it's on (assignee_id). Only who changed is saved, so
// someone who left stays on a tied knot while the rest of its people change.
export async function setKnotAssignees(
  knotId: string,
  projectId: string,
  ids: string[]
): Promise<void> {
  const now = await supabase.from('knot_assignees').select('profile_id').eq('knot_id', knotId)
  fail(now.error)
  const had = new Set((now.data ?? []).map((a) => a.profile_id))
  const off = [...had].filter((id) => !ids.includes(id))
  const on = [...new Set(ids)].filter((id) => !had.has(id))
  if (off.length) {
    const { error } = await supabase
      .from('knot_assignees')
      .delete()
      .eq('knot_id', knotId)
      .in('profile_id', off)
    fail(error)
  }
  if (!on.length) return
  const { error } = await supabase
    .from('knot_assignees')
    .insert(on.map((profile_id) => ({ knot_id: knotId, project_id: projectId, profile_id })))
  fail(error)
}

export async function deleteKnot(id: string): Promise<void> {
  const { error } = await supabase.from('knots').delete().eq('id', id)
  fail(error)
}

export async function addKnotComment(knotId: string, body: string): Promise<void> {
  const { error } = await supabase
    .from('knot_comments')
    .insert({ knot_id: knotId, body: body.trim() })
  fail(error)
}

// ---- Artifacts ----------------------------------------------------------------

export type NewArtifact = {
  projectId: string
  threadId: string | null
  name: string
  kind: ArtifactKindRow
  source: string
  location?: string | null
  url?: string | null
  body?: string | null
}

export async function addArtifact(input: NewArtifact): Promise<string> {
  const { data, error } = await supabase
    .from('artifacts')
    .insert({
      project_id: input.projectId,
      thread_id: input.threadId,
      name: input.name.trim(),
      kind: input.kind,
      source: input.source,
      location: input.location ?? null,
      url: input.url ?? null,
      body: input.body ?? null
    })
    .select('id')
    .single()
  fail(error)
  return data!.id
}

export async function moveArtifact(id: string, threadId: string | null): Promise<void> {
  const { error } = await supabase.from('artifacts').update({ thread_id: threadId }).eq('id', id)
  fail(error)
}

export async function updateArtifact(
  id: string,
  patch: Partial<{ name: string; url: string | null; location: string | null; source: string }>
): Promise<void> {
  const { error } = await supabase.from('artifacts').update(patch).eq('id', id)
  fail(error)
}

// Says an artifact was built from another one in its project, or takes that away. A plain link: both stay where they
// are. Saying it twice is fine.
export async function addBuiltFrom(
  projectId: string,
  artifactId: string,
  sourceId: string
): Promise<void> {
  const { error } = await supabase
    .from('artifact_sources')
    .insert({ project_id: projectId, artifact_id: artifactId, source_id: sourceId })
  if (error?.code === '23505') return
  fail(error)
}

export async function removeBuiltFrom(artifactId: string, sourceId: string): Promise<void> {
  const { error } = await supabase
    .from('artifact_sources')
    .delete()
    .eq('artifact_id', artifactId)
    .eq('source_id', sourceId)
  fail(error)
}

// A doc kept in Whyspace, saved from its overlay (Keller, Nov 24): its whole new text, which the database keeps as a
// new version with you as who saved it. Like an AI tool's update, it says which version it started from: when someone
// saved a newer one meanwhile, nothing is saved and it says which one is newest now, so nobody writes over it. It
// answers the new version's number, or null when the text is the newest version's already.
export class NewerVersion extends Error {
  constructor(readonly newest: number) {
    super(`Someone saved v${newest} while you were typing.`)
  }
}

export async function saveDocText(
  id: string,
  text: string,
  basedOn: number
): Promise<number | null> {
  const { data, error } = await supabase
    .from('artifact_versions')
    .select('number, body')
    .eq('artifact_id', id)
    .order('number', { ascending: false })
    .limit(1)
    .maybeSingle()
  fail(error)
  const newest = data?.number ?? 0
  if (newest > basedOn) throw new NewerVersion(newest)
  // The same words as the newest version make no new version (the database only keeps a changed text).
  if (data && data.body === text) return null
  const { error: saved } = await supabase.from('artifacts').update({ body: text }).eq('id', id)
  fail(saved)
  return newest + 1
}

// An upload is stored in the artifact-files store at <project>/<artifact>/<file>. The store only takes
// files for an artifact that exists, so the artifact goes in first and comes out again if the upload fails.
export async function addArtifactFile(input: {
  projectId: string
  threadId: string | null
  name: string
  file: File
}): Promise<string> {
  const id = crypto.randomUUID()
  const path = `${input.projectId}/${id}/${input.file.name.replace(/[^\w.-]+/g, '-')}`
  const { error } = await supabase.from('artifacts').insert({
    id,
    project_id: input.projectId,
    thread_id: input.threadId,
    name: input.name.trim().slice(0, 120),
    kind: 'doc',
    source: 'Whyspace',
    location: `Uploaded · ${input.file.name}`.slice(0, 120),
    file_path: path
  })
  fail(error)
  const upload = await supabase.storage
    .from('artifact-files')
    .upload(path, input.file, { contentType: input.file.type })
  if (upload.error) {
    await supabase.from('artifacts').delete().eq('id', id)
    fail(upload.error)
  }
  return id
}

// Removes the artifact, and its stored file if it has one.
// Archiving takes an artifact out of every list, your Bobbin's answers and AI tools' searches, and Restore brings it
// back. Anyone in its project does either; the database writes who and when, and keeps it as it was while archived.
export async function archiveArtifact(id: string): Promise<void> {
  const { data, error } = await supabase
    .from('artifacts')
    .update({ archived_at: new Date().toISOString() })
    .eq('id', id)
    .select('id')
  fail(error)
  if (!data?.length) throw new Error(NOT_IN_YOUR_PROJECTS)
}

export async function restoreArtifact(id: string): Promise<void> {
  const { data, error } = await supabase
    .from('artifacts')
    .update({ archived_at: null })
    .eq('id', id)
    .select('id')
  fail(error)
  if (!data?.length) throw new Error(NOT_IN_YOUR_PROJECTS)
}

// A stored file opens through a link that works for an hour.
export async function fileLink(filePath: string): Promise<string> {
  const links = await signedLinks('artifact-files', [filePath])
  const link = links[filePath]
  if (!link) throw new Error('That file isn’t there anymore.')
  return link
}

// A stored text file's words (a .md upload, shown as a doc): fetched once through its hour-long link, then kept for
// as long as the app is open. Uploads never change in place, so the same path is always the same words.
const fileTexts = new Map<string, Promise<string>>()
export function fileText(filePath: string): Promise<string> {
  let text = fileTexts.get(filePath)
  if (!text) {
    text = fileLink(filePath)
      .then((link) => fetch(link))
      .then((res) => {
        if (!res.ok) throw new Error('That file didn’t load.')
        return res.text()
      })
    // A failure isn't kept, so Try again asks again.
    text.catch(() => fileTexts.delete(filePath))
    fileTexts.set(filePath, text)
  }
  return text
}

// An older version of a doc, when someone opens it. A version never changes once saved, so it's kept for as long as
// the app is open.
const versionTexts = new Map<string, Promise<string>>()
export function versionText(versionId: string): Promise<string> {
  let text = versionTexts.get(versionId)
  if (!text) {
    text = Promise.resolve(
      supabase.from('artifact_versions').select('body').eq('id', versionId).maybeSingle()
    ).then(({ data, error }) => {
      fail(error)
      if (!data) throw new Error('That version isn’t there anymore.')
      return data.body
    })
    text.catch(() => versionTexts.delete(versionId))
    versionTexts.set(versionId, text)
  }
  return text
}

// ---- Projects and threads -----------------------------------------------------

export async function createProject(
  workspaceId: string,
  name: string,
  brief: string,
  icon: string,
  color: MarkColor
): Promise<string> {
  const { data, error } = await supabase.rpc('create_project', {
    p_workspace_id: workspaceId,
    p_name: name.trim(),
    p_brief: brief.trim(),
    p_icon: icon,
    p_color: color
  })
  fail(error)
  return data!
}

export async function updateProject(
  id: string,
  patch: Partial<{
    name: string
    brief: string | null
    icon: string
    color: MarkColor
    archived_at: string | null
  }>
): Promise<void> {
  const { error } = await supabase.from('projects').update(patch).eq('id', id)
  fail(error)
}

// Your own pin and last visit; nobody else's. A project you pin again goes to the end of your pinned ones.
export async function setProjectPinned(
  projectId: string,
  meId: string,
  pinned: boolean
): Promise<void> {
  const { error } = await supabase
    .from('project_members')
    .update(pinned ? { pinned, pin_position: null } : { pinned })
    .eq('project_id', projectId)
    .eq('profile_id', meId)
  fail(error)
}

// Your pinned projects' order in the sidebar: each project's place, from 0. Only your own rows.
export async function setPinPositions(
  meId: string,
  places: { projectId: string; position: number }[]
): Promise<void> {
  const results = await Promise.all(
    places.map(({ projectId, position }) =>
      supabase
        .from('project_members')
        .update({ pin_position: position })
        .eq('project_id', projectId)
        .eq('profile_id', meId)
    )
  )
  for (const r of results) fail(r.error)
}

export async function markProjectSeen(
  projectId: string,
  meId: string,
  at: string | null = new Date().toISOString()
): Promise<void> {
  const { error } = await supabase
    .from('project_members')
    .update({ last_seen_at: at })
    .eq('project_id', projectId)
    .eq('profile_id', meId)
  fail(error)
}

// You're working in a project (Keller, Dec 5): the database keeps the time, and Active projects reads it. The
// database writes at most once a minute for each project, and nothing for one you aren't in.
export async function touchProject(projectId: string): Promise<void> {
  const { error } = await supabase.rpc('touch_project', { p_project_id: projectId })
  fail(error)
}

export async function addThread(
  projectId: string,
  name: string,
  color: ThreadColor,
  icon: string,
  position: number
): Promise<string> {
  const { data, error } = await supabase
    .from('threads')
    .insert({ project_id: projectId, name: name.trim(), color, icon, position })
    .select('id')
    .single()
  fail(error)
  return data!.id
}

export async function updateThread(
  id: string,
  patch: Partial<{
    name: string
    color: ThreadColor
    icon: string
    intent: string | null
    archived_at: string | null
    position: number
  }>
): Promise<void> {
  const { error } = await supabase.from('threads').update(patch).eq('id', id)
  fail(error)
}

export async function setThreadHidden(threadId: string, hidden: boolean): Promise<void> {
  const { error } = hidden
    ? await supabase.from('hidden_threads').insert({ thread_id: threadId })
    : await supabase.from('hidden_threads').delete().eq('thread_id', threadId)
  fail(error)
}

// ---- Today --------------------------------------------------------------------

export async function markNotice(
  id: string,
  patch: Partial<{ read_at: string | null; done_at: string | null }>
): Promise<void> {
  const { error } = await supabase.from('notices').update(patch).eq('id', id)
  fail(error)
}

export type SkipTarget = {
  decision_id?: string
  knot_id?: string
  notice_id?: string
  duet_action_id?: string
}

export async function skipNeeds(targets: SkipTarget[]): Promise<void> {
  const { error } = await supabase.from('skipped_needs').insert(targets)
  fail(error)
}

export async function unskipNeeds(ids: string[]): Promise<void> {
  const { error } = await supabase.from('skipped_needs').delete().in('id', ids)
  fail(error)
}

// Marks a question a teammate asked your Duet as answered by you. Only you see your Duet's
// questions, so the teammate hears the answer in a chat (answerAsk).
export async function answerDuetQuestion(id: string, answer: string): Promise<void> {
  const { error } = await supabase
    .from('duet_actions')
    .update({ answer: answer.trim() })
    .eq('id', id)
  fail(error)
}

// Your answer to a question a teammate asked your Duet. It goes to them in the chat they asked in,
// quoting their question, and your Duet stops holding it. A question asked outside Whyspace has no
// chat here, so only the answer is kept.
export async function answerAsk(id: string, answer: string): Promise<void> {
  const asked = await supabase
    .from('chat_messages')
    .select('id, chat_id')
    .eq('duet_action_id', id)
    .order('created_at')
    .limit(1)
  fail(asked.error)
  const question = asked.data?.[0]
  if (question)
    await sendChatMessage({ chatId: question.chat_id, body: answer, quoteId: question.id })
  await answerDuetQuestion(id, answer)
}

export type NewMeeting = {
  projectId: string
  title: string
  startsAt: string
  endsAt: string
  people: string[]
  agenda?: string
}

// Schedules a meeting in a project's calendar and invites its people. You host it.
export async function scheduleMeeting(input: NewMeeting): Promise<string> {
  const { data, error } = await supabase
    .from('meetings')
    .insert({
      project_id: input.projectId,
      title: input.title.trim(),
      agenda: input.agenda?.trim() || null,
      starts_at: input.startsAt,
      ends_at: input.endsAt
    })
    .select('id')
    .single()
  fail(error)
  if (input.people.length) {
    const { error: invited } = await supabase.from('meeting_attendees').insert(
      input.people.map((profile_id) => ({
        meeting_id: data!.id,
        project_id: input.projectId,
        profile_id
      }))
    )
    fail(invited)
  }
  return data!.id
}

export async function updateMeeting(
  id: string,
  patch: Partial<{ title: string; agenda: string | null; starts_at: string; ends_at: string }>
): Promise<void> {
  const { error } = await supabase.from('meetings').update(patch).eq('id', id)
  fail(error)
}

// Only the person who scheduled a meeting can cancel it.
export async function cancelMeeting(id: string): Promise<void> {
  const { error } = await supabase.from('meetings').delete().eq('id', id)
  fail(error)
}

// 'invited' takes an answer back, so the invite waits for one again.
export async function answerMeeting(
  meetingId: string,
  meId: string,
  response: 'accepted' | 'declined' | 'invited'
): Promise<void> {
  const { error } = await supabase
    .from('meeting_attendees')
    .update({ response, responded_at: response === 'invited' ? null : new Date().toISOString() })
    .eq('meeting_id', meetingId)
    .eq('profile_id', meId)
  fail(error)
}

// Records the decision an answer was saved as, so the question stops offering to save it.
export async function markAnswerSaved(id: string, decisionId: string): Promise<void> {
  const { error } = await supabase
    .from('duet_actions')
    .update({ saved_decision_id: decisionId })
    .eq('id', id)
  fail(error)
}

// ---- Chats --------------------------------------------------------------------

// Your chats in every workspace you're in: DMs and groups, who is in them, the threads they talk
// about and what was said. Only a chat's members see it, and a note to yourself comes back only
// to you. The screens show the chats of the workspace that's showing (app/chats-model.ts).
export async function loadChatRows() {
  const q = await Promise.all([
    every(() =>
      supabase
        .from('chats')
        .select('id, workspace_id, kind, name, created_by, created_at')
        .order('created_at')
    ),
    every(
      () => supabase.from('chat_members').select('chat_id, profile_id, joined_at, last_read_at'),
      'chat_id',
      'profile_id'
    ),
    every(
      () =>
        supabase.from('chat_threads').select('chat_id, thread_id, linked_at').order('linked_at'),
      'chat_id',
      'thread_id'
    ),
    every(() =>
      supabase
        .from('chat_messages')
        .select(
          'id, chat_id, author_id, by_duet, body, quote_id, reply_to_id, answered_from_id, sure, caught_decision_id, clash_id, duet_action_id, only_for_author, created_at, edited_at'
        )
        .order('created_at')
    ),
    every(
      () =>
        supabase
          .from('chat_message_decisions')
          .select('message_id, decision_id, position')
          .order('position'),
      'message_id',
      'decision_id'
    ),
    // What your Bobbin asks you about messages of yours and you haven't answered. Only you see them.
    every(() =>
      supabase
        .from('duet_log_asks')
        .select(
          'id, chat_id, message_id, mode, project_id, thread_id, title, why, decided, deciders, created_at'
        )
        .is('answer', null)
        .order('created_at')
    )
  ])
  for (const r of q) fail(r.error)
  const [chats, members, threads, messages, cards, asks] = q
  return {
    chats: chats.data ?? [],
    members: members.data ?? [],
    threads: threads.data ?? [],
    messages: messages.data ?? [],
    cards: cards.data ?? [],
    asks: asks.data ?? []
  }
}

export type ChatRows = Awaited<ReturnType<typeof loadChatRows>>

// ---- Live chat ------------------------------------------------------------------

// A change in your chats, as Realtime sends it the moment it's saved
// (supabase/migrations/20261118010000_live_chat.sql). A new or changed row comes whole. A deleted
// one comes with only its id: the row is gone, so the access rules can't be checked on it, and
// everyone listening hears it. An id you don't have is from someone else's chat.
export type ChatNews =
  | { kind: 'message'; row: ChatRows['messages'][number] }
  | { kind: 'message gone'; id: string }
  | { kind: 'chat'; row: ChatRows['chats'][number] }
  | { kind: 'chat gone'; id: string }

// A heard row holds what loadChatRows reads, so it can stand in for a loaded one.
const heardMessage = (m: Tables<'chat_messages'>): ChatRows['messages'][number] => ({
  id: m.id,
  chat_id: m.chat_id,
  author_id: m.author_id,
  by_duet: m.by_duet,
  body: m.body,
  quote_id: m.quote_id,
  reply_to_id: m.reply_to_id,
  answered_from_id: m.answered_from_id,
  sure: m.sure,
  caught_decision_id: m.caught_decision_id,
  clash_id: m.clash_id,
  duet_action_id: m.duet_action_id,
  only_for_author: m.only_for_author,
  created_at: m.created_at,
  edited_at: m.edited_at
})
const heardChat = (c: Tables<'chats'>): ChatRows['chats'][number] => ({
  id: c.id,
  workspace_id: c.workspace_id,
  kind: c.kind,
  name: c.name,
  created_by: c.created_by,
  created_at: c.created_at
})

// Each listening gets its own channel, so stopping one never closes the next.
let listens = 0

// Hears what changes in your chats while the app is open: new messages, a message's new words, a
// deleted message and a group's new name. Realtime sends each new or changed row only to the
// people the access rules let read it, like a load does. `onListening` runs each time hearing
// starts: the first time, and again after the connection dropped and came back, since anything
// said in between wasn't heard. `onOff` runs if Realtime isn't on for chats in this project; then
// nothing is heard, and chats load the way they did before. Returns a function that stops it.
export function listenToChatRows(
  onNews: (news: ChatNews) => void,
  onListening: () => void,
  onOff: () => void
): () => void {
  const channel = supabase.channel(`chats-${++listens}`, {
    // Listening has started once the database sends changes, not just once the channel is open.
    config: { postgres_changes_options: { wait: true } }
  })
  channel
    .on<Tables<'chat_messages'>>(
      'postgres_changes',
      { event: '*', schema: 'public', table: 'chat_messages' },
      (p) => {
        if (p.eventType !== 'DELETE') onNews({ kind: 'message', row: heardMessage(p.new) })
        else if (p.old.id) onNews({ kind: 'message gone', id: p.old.id })
      }
    )
    .on<Tables<'chats'>>(
      'postgres_changes',
      { event: '*', schema: 'public', table: 'chats' },
      (p) => {
        if (p.eventType !== 'DELETE') onNews({ kind: 'chat', row: heardChat(p.new) })
        else if (p.old.id) onNews({ kind: 'chat gone', id: p.old.id })
      }
    )
    .subscribe((status, err) => {
      if (status === 'SUBSCRIBED') onListening()
      else if (
        status === 'CHANNEL_ERROR' &&
        /RealtimeDisabledForConfiguration|Unable to subscribe/i.test(err?.message ?? '')
      ) {
        // Asking again won't turn it on, so stop asking.
        void supabase.removeChannel(channel)
        onOff()
      }
      // Anything else (offline, a timeout) joins again by itself, then says SUBSCRIBED.
    })
  return () => {
    void supabase.removeChannel(channel)
  }
}

export type NewChatMessage = {
  // Its id, when the app makes one: the message keeps it from the moment it shows.
  id?: string
  chatId: string
  body: string
  // The message it quotes, in the same chat.
  quoteId?: string | null
  // Decision cards under it.
  cards?: string[]
  // Your Duet says it for you, like the note that an answer was saved.
  byDuet?: boolean
  // A note only you see.
  onlyForAuthor?: boolean
  // A Duet's reply: the question it answers, the decision it answers from, and how sure it is.
  replyToId?: string | null
  answeredFromId?: string | null
  sure?: Enums['duet_sure'] | null
  // The clash your Duet brings both people in for.
  clashId?: string | null
}

// Says something in a chat as the signed-in person (the database fills in the author).
export async function sendChatMessage(input: NewChatMessage): Promise<string> {
  const { data, error } = await supabase
    .from('chat_messages')
    .insert({
      ...(input.id && { id: input.id }),
      chat_id: input.chatId,
      body: input.body.trim(),
      quote_id: input.quoteId ?? null,
      by_duet: input.byDuet ?? false,
      only_for_author: input.onlyForAuthor ?? false,
      reply_to_id: input.replyToId ?? null,
      answered_from_id: input.answeredFromId ?? null,
      sure: input.sure ?? null,
      clash_id: input.clashId ?? null
    })
    .select('id')
    .single()
  fail(error)
  if (input.cards?.length) {
    const { error: carded } = await supabase.from('chat_message_decisions').insert(
      input.cards.map((decision_id, position) => ({
        message_id: data!.id,
        decision_id,
        position
      }))
    )
    fail(carded)
  }
  return data!.id
}

// You've read a chat up to `at`.
export async function markChatRead(chatId: string, meId: string, at: string): Promise<void> {
  const { error } = await supabase
    .from('chat_members')
    .update({ last_read_at: at })
    .eq('chat_id', chatId)
    .eq('profile_id', meId)
  fail(error)
}

// One person and no name opens your DM with them in a workspace (the one you have there, if
// any). Anything else starts a group, linked to the threads it talks about. It takes anyone you
// can see in the workspace. Returns the chat's id.
export async function startChat(
  workspaceId: string,
  people: string[],
  name?: string,
  threadIds?: string[]
): Promise<string> {
  const { data, error } = await supabase.rpc('start_chat', {
    p_workspace_id: workspaceId,
    p_people: people,
    ...(name?.trim() ? { p_name: name.trim() } : {}),
    ...(threadIds?.length ? { p_thread_ids: threadIds } : {})
  })
  fail(error)
  return data!
}

// Links a chat to a thread it talks about, or takes the link away.
export async function setChatThread(
  chatId: string,
  threadId: string,
  linked: boolean
): Promise<void> {
  const { error } = linked
    ? await supabase.from('chat_threads').insert({ chat_id: chatId, thread_id: threadId })
    : await supabase.from('chat_threads').delete().eq('chat_id', chatId).eq('thread_id', threadId)
  fail(error)
}

// A group's new name. A DM has none of its own: it's named after the other person.
export async function renameChat(chatId: string, name: string): Promise<void> {
  const { error } = await supabase.from('chats').update({ name: name.trim() }).eq('id', chatId)
  fail(error)
}

// Adds people to a group you're in. The access rules take anyone you can see in its workspace.
export async function addChatMembers(chatId: string, people: string[]): Promise<void> {
  const { error } = await supabase
    .from('chat_members')
    .insert(people.map((profile_id) => ({ chat_id: chatId, profile_id })))
  fail(error)
}

// You leave a group. What you said there stays.
export async function leaveChat(chatId: string, meId: string): Promise<void> {
  const { error } = await supabase
    .from('chat_members')
    .delete()
    .eq('chat_id', chatId)
    .eq('profile_id', meId)
  fail(error)
}

// Changes what one of your messages says. The database marks it as edited.
export async function editChatMessage(id: string, body: string): Promise<void> {
  const { error } = await supabase.from('chat_messages').update({ body: body.trim() }).eq('id', id)
  fail(error)
}

// Deletes one of your messages.
export async function deleteChatMessage(id: string): Promise<void> {
  const { error } = await supabase.from('chat_messages').delete().eq('id', id)
  fail(error)
}

// ---- Duet ---------------------------------------------------------------------

// Your chats with your Duet in every workspace you're in, latest first, with how sure each answer
// was and what it cites. Only you see them. The Duet tab shows the ones of the workspace that's
// showing.
export async function loadDuetRows() {
  const driveChanges = loadDriveChanges()
  const q = await Promise.all([
    every(() =>
      supabase
        .from('duet_chats')
        .select('id, workspace_id, title, created_at, updated_at')
        .order('updated_at', { ascending: false })
    ),
    every(() =>
      supabase
        .from('duet_messages')
        .select('id, chat_id, role, body, caught, caught_project_id, sure, created_at')
        .order('created_at')
    ),
    every(() =>
      supabase
        .from('duet_message_refs')
        .select('id, message_id, decision_id, artifact_id, version, position')
        .order('position')
    ),
    every(() =>
      supabase
        .from('duet_logs')
        .select('id, message_id, title, why, decided, decision_id, created_at, logged_at')
        .order('created_at')
    )
  ])
  const [chats, messages, refs, logs] = q
  for (const r of [chats, messages, refs]) fail(r.error)
  // A database without it yet (before the migration tell_your_bobbin) has nothing logged from here.
  if (logs.error?.code !== 'PGRST205') fail(logs.error)
  return {
    chats: chats.data ?? [],
    messages: messages.data ?? [],
    refs: refs.data ?? [],
    logs: logs.data ?? [],
    // The changes to Google Drive files your Bobbin suggested in its answers (Keller, Dec 11).
    changes: await driveChanges
  }
}

export type DuetRows = Awaited<ReturnType<typeof loadDuetRows>>

// A new chat with your Duet in a workspace. It has no title of its own: it's named by its first
// question.
export async function startDuetChat(workspaceId: string): Promise<string> {
  const { data, error } = await supabase
    .from('duet_chats')
    .insert({ title: null, workspace_id: workspaceId })
    .select('id')
    .single()
  fail(error)
  return data!.id
}

export type NewDuetMessage = {
  chatId: string
  role: Enums['duet_role']
  body: string
  // The answer shows While you were away, for one project or all of them.
  caught?: boolean
  caughtProjectId?: string | null
  // The decisions the answer cites.
  decisions?: string[]
}

// One message in a chat with your Duet. The chat moves to the top of your list.
export async function addDuetMessage(input: NewDuetMessage): Promise<string> {
  const { data, error } = await supabase
    .from('duet_messages')
    .insert({
      chat_id: input.chatId,
      role: input.role,
      body: input.body.trim(),
      caught: input.caught ?? false,
      caught_project_id: input.caughtProjectId ?? null
    })
    .select('id')
    .single()
  fail(error)
  if (input.decisions?.length) {
    const { error: cited } = await supabase.from('duet_message_refs').insert(
      input.decisions.map((decision_id, position) => ({
        message_id: data!.id,
        decision_id,
        position
      }))
    )
    fail(cited)
  }
  const { error: touched } = await supabase
    .from('duet_chats')
    .update({ updated_at: new Date().toISOString() })
    .eq('id', input.chatId)
  fail(touched)
  return data!.id
}

// ---- Asking your Duet -----------------------------------------------------------

// A question holds this many characters. The duet function holds the same number.
export const MAX_QUESTION = 2000

// What an answer cites: a decision, or a doc with the version your Duet read.
export type DuetRef = { decision_id: string } | { artifact_id: string; version?: number }

// What your Duet is doing while it answers: its next words, or the doc it opened to read. What it
// wrote before opening a doc isn't the answer, so those words go.
// It may also be suggesting a change to a Google Drive file (Keller, Dec 11), which isn't the answer either.
export type DuetNews =
  | { type: 'text'; text: string }
  | { type: 'reading'; doc: string | null }
  | { type: 'changing'; doc: string | null }

// Your Duet's whole answer. `stop` says how it ended: at its end, cut off for length, or declined.
// A dry run saves nothing, so it has no chat, and says what it used and quoted instead.
export type DuetAnswered = {
  text: string
  sure: Enums['duet_sure'] | null
  refs: DuetRef[]
  stop: 'end' | 'cut' | 'refused'
  chatId?: string
  usage?: {
    model: string
    input: number
    cacheWrite: number
    cacheRead: number
    output: number
    requests: number
    costUsd: number
  }
  quotes?: { source: string; title: string; quote: string }[]
  // You told your Bobbin something you decided, and it logged it in your name, or asks which project
  // it's for (no decision yet). The answer is its slip.
  logged?: { logId: string; decisionId: string | null; decided: boolean }
  // The changes to Google Drive files it suggested: their ids once saved, the changes themselves in a dry run.
  changes?: unknown[]
}

export type DuetQuestion = {
  workspaceId: string
  question: string
  // The chat it's asked in. Without one, a new chat starts.
  chatId?: string
  // Where it was asked from: a decision's window, or a project.
  about?: { decision?: string; project?: string }
  // Answer without saving the question or the answer: the testing page's runs.
  dry?: boolean
}

// What your Duet says when it couldn't answer, in its own voice.
export const COULDNT_ANSWER = 'I couldn’t answer that. Try again in a moment.'
// Why your Duet didn't answer, as errorCode() reads it. ai_off: the owner turned AI off for the
// workspace. no_credits: the workspace has used this month's AI credits. dropped: the answer broke off on its way here, and may still have been saved.
const unanswered = (message: string, code?: string): Error =>
  Object.assign(new Error(message), code ? { code } : {})

// How long an answer may take to start arriving, and how long it may take in all. The function
// ends an answer itself after about 70 seconds, so one still open past this has broken off.
const ANSWER_STARTS_MS = 30_000
const ANSWER_ENDS_MS = 90_000

// Asks your Duet a question. The duet Edge Function holds the key to Claude; it reads the
// decisions and docs you can see, as you, and answers from them. `hear` gets the answer's words
// as they're written. The question and its answer are saved together once the answer is whole, so
// when this fails nothing was saved.
export async function askDuetQuestion(
  input: DuetQuestion,
  hear: (news: DuetNews) => void = () => undefined
): Promise<DuetAnswered> {
  const { data, error } = await supabase.functions.invoke('duet', {
    body: {
      job: 'ask',
      workspace_id: input.workspaceId,
      question: input.question,
      ...(input.chatId && { chat_id: input.chatId }),
      ...(input.about?.decision && { about: { decision_id: input.about.decision } }),
      ...(!input.about?.decision &&
        input.about?.project && { about: { project_id: input.about.project } }),
      // Your own date, so "today" means your today.
      today: toDay(new Date()),
      ...(input.dry && { dry: true })
    },
    timeout: ANSWER_STARTS_MS
  })
  if (error instanceof FunctionsHttpError) {
    const reply = await error.context.json().catch(() => null)
    throw unanswered(
      typeof reply?.error === 'string' ? reply.error : COULDNT_ANSWER,
      typeof reply?.code === 'string' ? reply.code : undefined
    )
  }
  if (error instanceof FunctionsFetchError) throw new Error(CANT_REACH)
  if (error || !(data instanceof Response) || !data.body) throw unanswered(COULDNT_ANSWER)

  // The answer arrives one event at a time: "data: {…}", then an empty line.
  const reader = data.body.getReader()
  const tooLong = window.setTimeout(
    () => void reader.cancel().catch(() => undefined),
    ANSWER_ENDS_MS
  )
  const decoder = new TextDecoder()
  let held = ''
  let answered: DuetAnswered | undefined
  try {
    for (;;) {
      const { done, value } = await reader.read()
      if (done) break
      held += decoder.decode(value, { stream: true }).replace(/\r\n/g, '\n')
      for (let cut = held.indexOf('\n\n'); cut >= 0; cut = held.indexOf('\n\n')) {
        const event = held.slice(0, cut)
        held = held.slice(cut + 2)
        for (const line of event.split('\n')) {
          if (!line.startsWith('data:')) continue
          const said = JSON.parse(line.slice(5)) as Record<string, unknown>
          if (said.type === 'text' && typeof said.text === 'string')
            hear({ type: 'text', text: said.text })
          else if (said.type === 'reading' || said.type === 'changing')
            hear({ type: said.type, doc: typeof said.doc === 'string' ? said.doc : null })
          else if (said.type === 'error')
            throw unanswered(
              typeof said.error === 'string' ? said.error : COULDNT_ANSWER,
              typeof said.code === 'string' ? said.code : 'failed'
            )
          else if (said.type === 'done')
            answered = {
              text: String(said.text ?? ''),
              sure: (said.sure as DuetAnswered['sure']) ?? null,
              refs: Array.isArray(said.refs) ? (said.refs as DuetRef[]) : [],
              stop: (said.stop as DuetAnswered['stop']) ?? 'end',
              chatId: typeof said.chat_id === 'string' ? said.chat_id : undefined,
              usage: said.usage as DuetAnswered['usage'],
              quotes: said.quotes as DuetAnswered['quotes'],
              logged: loggedOf(said.logged),
              changes: Array.isArray(said.changes) ? said.changes : undefined
            }
        }
      }
    }
  } catch (e) {
    // Its own refusal says why. Anything else is the connection breaking off mid-answer.
    if (errorCode(e)) throw e
    throw unanswered(COULDNT_ANSWER, 'dropped')
  } finally {
    window.clearTimeout(tooLong)
  }
  if (!answered) throw unanswered(COULDNT_ANSWER, 'dropped')
  if (answered.logged?.decided && answered.logged.decisionId)
    decisionSaved(answered.logged.decisionId)
  return answered
}

const loggedOf = (said: unknown): DuetAnswered['logged'] => {
  const l = said as { log_id?: unknown; decision_id?: unknown; decided?: unknown } | null
  if (!l || typeof l.log_id !== 'string') return undefined
  return {
    logId: l.log_id,
    decisionId: typeof l.decision_id === 'string' ? l.decision_id : null,
    decided: l.decided !== false
  }
}

// Which project a decision you told your Bobbin is for, when it couldn't tell: logs it there in your
// name, from your message. Resolves to the decision's id.
export async function logTold(
  log: { id: string; decided: boolean },
  projectId: string
): Promise<string> {
  const { data, error } = await supabase.rpc('log_told', {
    p_log_id: log.id,
    p_project_id: projectId
  })
  fail(error)
  if (log.decided) decisionSaved(data!)
  return data!
}

// Names a chat with your Duet, in place of its first question.
export async function renameDuetChat(id: string, title: string): Promise<void> {
  const { error } = await supabase.from('duet_chats').update({ title: title.trim() }).eq('id', id)
  fail(error)
}

// Deletes a chat with your Duet, with everything said in it.
export async function deleteDuetChat(id: string): Promise<void> {
  const { error } = await supabase.from('duet_chats').delete().eq('id', id)
  fail(error)
}

// ---- Saved views --------------------------------------------------------------

// A saved view as the app keeps it. Whose it is stays with the database, which fills it in.
export type SavedViewRow = Pick<
  Tables<'saved_views'>,
  | 'id'
  | 'project_id'
  | 'page'
  | 'name'
  | 'filters'
  | 'sort_key'
  | 'sort_desc'
  | 'locked'
  | 'position'
>

// Saves your views in one go: a new id adds a view, a known one replaces it (lib/saved-views.ts
// makes the ids).
export async function saveViews(rows: SavedViewRow[]): Promise<void> {
  if (!rows.length) return
  const { error } = await supabase.from('saved_views').upsert(rows, { onConflict: 'id' })
  fail(error)
}

export async function deleteViews(ids: string[]): Promise<void> {
  if (!ids.length) return
  const { error } = await supabase.from('saved_views').delete().in('id', ids)
  fail(error)
}

// ---- You ----------------------------------------------------------------------

export async function updateProfile(
  id: string,
  patch: Partial<{ name: string; title: string | null; avatar_path: string | null }>
): Promise<void> {
  const { error } = await supabase.from('profiles').update(patch).eq('id', id)
  fail(error)
}

// Your photo goes in your own folder of the avatars store; the people you work with see it.
// You keep one: the photo it replaces is removed.
export async function uploadPhoto(profileId: string, file: File): Promise<void> {
  const before = await photoPath(profileId)
  const path = await storePicture('avatars', profileId, file)
  try {
    await updateProfile(profileId, { avatar_path: path })
  } catch (e) {
    await dropPicture('avatars', path)
    throw e
  }
  await dropPicture('avatars', before)
}

// Back to your initials.
export async function removePhoto(profileId: string): Promise<void> {
  const before = await photoPath(profileId)
  await updateProfile(profileId, { avatar_path: null })
  await dropPicture('avatars', before)
}

async function photoPath(profileId: string): Promise<string | null> {
  const { data, error } = await supabase
    .from('profiles')
    .select('avatar_path')
    .eq('id', profileId)
    .maybeSingle()
  fail(error)
  return data?.avatar_path ?? null
}

export type SettingsPatch = Partial<
  Pick<
    Tables<'member_settings'>,
    | 'duet_level'
    | 'duet_asks_to_log'
    | 'email_decisions_to_confirm'
    | 'email_updates_to_make'
    | 'email_clashes'
    | 'email_meeting_invites'
    | 'email_mentions'
  >
>

// Duet faces: everyone's you can see, by profile id, saved on their account. Resolves to null when
// the database doesn't keep them yet (its migration hasn't run), so faces stay on this computer.
export async function loadDuetFaces(): Promise<Record<string, unknown> | null> {
  const { data, error } = await supabase.from('profiles').select('id, duet_face')
  if (error) {
    if (error.code === '42703' || /duet_face/.test(error.message)) return null
    fail(error)
  }
  return Object.fromEntries((data ?? []).flatMap((p) => (p.duet_face ? [[p.id, p.duet_face]] : [])))
}

// Your Duet's face, or null for the starting one.
export async function saveDuetFace(profileId: string, face: object | null): Promise<void> {
  const { error } = await supabase
    .from('profiles')
    .update({ duet_face: face as Json })
    .eq('id', profileId)
  fail(error)
}

// Your own settings: how your Bobbin answers teammates, whether it asks to log decisions you make in
// chats, and what Whyspace emails you about.
export async function saveSettings(profileId: string, patch: SettingsPatch): Promise<void> {
  const { error } = await supabase
    .from('member_settings')
    .upsert({ profile_id: profileId, ...patch }, { onConflict: 'profile_id' })
  fail(error)
}

// The signed-in person's name and photo, for a page that shows before the workspace loads (the
// allow page). Null when no workspace has this account yet.
export async function myAccount(userId: string): Promise<{ name: string; photo?: string } | null> {
  const { data, error } = await supabase
    .from('profiles')
    .select('name, avatar_path')
    .eq('user_id', userId)
    .limit(1)
  fail(error)
  const me = data?.[0]
  if (!me) return null
  // A photo that can't be linked right now falls back to their initials.
  const links = me.avatar_path
    ? await signedLinks('avatars', [me.avatar_path]).catch(() => ({}))
    : {}
  return { name: me.name, photo: me.avatar_path ? links[me.avatar_path] : undefined }
}

// ---- AI tools -----------------------------------------------------------------

// A connection, with the address it sends people back to when the allow page noted one
// (my_tool_addresses): it says which of a tool's places it's in (Place.has in lib/tools.ts).
export type ConnectedTool =
  Database['public']['Functions']['my_connected_tools']['Returns'][number] & {
    back_to?: string | null
  }

// The AI tools you connected to Whyspace, like Claude or ChatGPT, under the names the database
// checked (private.tool_name).
export async function connectedTools(): Promise<ConnectedTool[]> {
  const [tools, addresses] = await Promise.all([
    supabase.rpc('my_connected_tools'),
    supabase.rpc('my_tool_addresses')
  ])
  fail(tools.error)
  // A database without the addresses yet (ai_tool_addresses) lists every tool without one.
  const at = new Map((addresses.data ?? []).map((a) => [a.client_id, a.back_to]))
  return (tools.data ?? []).map((t) => ({ ...t, back_to: at.get(t.client_id) ?? null }))
}

// Notes where the tool you just allowed sends people back to (note_tool_address), from Supabase's
// own record of the request. Supabase forgets the request once the tool has used its code, so the
// allow page asks right after Allow. `id` is the request's id as the allow page's address holds it.
export async function noteToolAddress(id: string): Promise<void> {
  const { error } = await supabase.rpc('note_tool_address', {
    p_authorization: decodeURIComponent(id)
  })
  fail(error)
}

// Whether AI tools can sign people in to Whyspace. Supabase's sign-in server for tools is a switch
// in its dashboard (Authentication › OAuth Server), off until someone turns it on, and a tool can
// only add itself when the server also lets tools register. Its own page says which, and anyone
// may read it. 'unknown' when the page can't be read, so nothing says "off" that didn't see it.
export type ToolSignIn = 'on' | 'no-registration' | 'off' | 'unknown'

export async function toolSignIn(): Promise<ToolSignIn> {
  try {
    const res = await fetch(projectUrl('/auth/v1/.well-known/oauth-authorization-server'))
    // Supabase only has the page while the server is switched on.
    if (res.status === 404) return 'off'
    if (!res.ok) return 'unknown'
    const said: unknown = await res.json()
    if (!said || typeof said !== 'object' || !('authorization_endpoint' in said)) return 'unknown'
    return 'registration_endpoint' in said ? 'on' : 'no-registration'
  } catch {
    return 'unknown'
  }
}

// Disconnects a tool. Supabase forgets that you allowed it and ends its sign-in, so the connector
// turns it away from its next request on. Connecting it again starts at the allow page.
export async function disconnectTool(clientId: string): Promise<void> {
  const { error } = await supabase.auth.oauth.revokeGrant({ clientId })
  fail(error)
}

// Ends your other connections to a tool you just allowed again, so it has one: the one it uses now.
// Claude and ChatGPT register themselves anew each time they connect, and Supabase keeps allowing
// the old registration, so Settings › Connectors would list the tool twice. `keep` is the client
// just allowed. Only for the tools a maker vouches for, by name (lib/tools.ts): an app on each of
// your computers is a connection of its own. `names` are every name the company's connections come
// in under (Grok and Grok Build). `at`, for a company whose apps sign in apart (Grok, ChatGPT), ends
// only the ones that came back to that same address (addressOf), so Grok Build's cloud agents never
// end Grok Bot's connection, the desktop app's or grok.com's, and ones under the same name whose
// address was never noted.
export async function replaceToolConnections(
  names: string[],
  keep: string,
  at?: { address: string; name: string }
): Promise<void> {
  if (!keep) return
  const older = (await connectedTools()).filter(
    (t) =>
      names.includes(t.name) &&
      t.client_id !== keep &&
      (!at || t.back_to === at.address || (!t.back_to && t.name === at.name))
  )
  await Promise.all(older.map((t) => disconnectTool(t.client_id)))
}

// Your sessions with AI tools and when each last logged, as one string: the news. Today asks for it
// to tell whether a tool logged something since everything was last loaded (app/tools-model.ts).
type ChatStamp = Pick<Tables<'tool_chats'>, 'id' | 'last_logged_at' | 'reviewed_at'>
const toolNews = (chats: ChatStamp[]): string =>
  chats
    .map((c) => `${c.id} ${c.last_logged_at} ${c.reviewed_at ?? ''}`)
    .sort()
    .join('\n')

// The news as the last full load saw it (loadWorkspaceRows). It is every chat of yours, whatever
// the screens go on to show of them.
let loadedToolNews = ''

/** The news now, and whether the last full load already had it. */
export async function toolChatNews(): Promise<{ news: string; loaded: boolean }> {
  const { data, error } = await supabase
    .from('tool_chats')
    .select('id, last_logged_at, reviewed_at')
  fail(error)
  const news = toolNews(data ?? [])
  return { news, loaded: news === loadedToolNews }
}

// You looked over what your AI tools logged: each session counts as looked over up to the newest decision
// it showed you (when it was logged, by the database's clock, so the computer's clock doesn't matter).
// What a tool logs after that shows on the card again. Null puts a session back as never looked over.
export async function reviewToolChats(upTo: Record<string, string | null>): Promise<void> {
  for (const [id, at] of Object.entries(upTo)) {
    const { error } = await supabase.from('tool_chats').update({ reviewed_at: at }).eq('id', id)
    fail(error)
  }
}

// What an AI tool asks for when it sends someone to the allow page (screens/allow-tool.tsx).
export type ToolRequest = {
  // The tool's client in Supabase's sign-in server. Claude and ChatGPT register a new one each time
  // they connect (replaceToolConnections).
  clientId: string
  // The name the tool registered under. Anyone can register under any name, so lib/tools.ts goes
  // by `backTo` to say who is asking.
  name: string
  // Where the tool takes the person next, with their answer.
  backTo: string
}

// Reads a tool's request from Supabase's sign-in server, as the signed-in person. `goTo` instead of
// a request means they already allowed this tool: Supabase said yes again, and that is where the
// tool is waiting. This and the answer below throw Supabase's own error, which says whether trying
// again can help (isAuthRetryableFetchError).
export async function toolRequest(id: string): Promise<ToolRequest | { goTo: string }> {
  const { data, error } = await supabase.auth.oauth.getAuthorizationDetails(id)
  if (error) throw error
  if (!('authorization_id' in data)) return { goTo: data.redirect_url }
  return {
    clientId: data.client?.id ?? '',
    name: data.client?.name ?? '',
    backTo: data.redirect_uri
  }
}

// Allows or refuses the request, and returns where the tool is waiting for the answer. Supabase
// would send the browser there by itself: the allow page checks the address first.
export async function answerToolRequest(id: string, answer: 'allow' | 'refuse'): Promise<string> {
  const { data, error } =
    answer === 'allow'
      ? await supabase.auth.oauth.approveAuthorization(id, { skipBrowserRedirect: true })
      : await supabase.auth.oauth.denyAuthorization(id, { skipBrowserRedirect: true })
  if (error) throw error
  return data.redirect_url
}

export type Hit = Database['public']['Functions']['search_all']['Returns'][number]

// Word search across what you can see: projects, threads, decisions, knots and artifacts.
export async function searchAll(query: string, limit = 30): Promise<Hit[]> {
  const { data, error } = await supabase.rpc('search_all', { p_query: query, p_limit: limit })
  fail(error)
  return data ?? []
}

// ---- Edge Functions -----------------------------------------------------------

// What an Edge Function said when it refused: its sentence, and the kind of refusal.
class Refused extends Error {
  constructor(
    message: string,
    readonly status: number,
    // A word the function adds when the app does something different for it, like drive's 'connect'.
    readonly why?: string
  ) {
    super(message)
  }
}
// The thing asked about isn't there anymore, like a used invite.
const isGone = (e: unknown): boolean => e instanceof Refused && e.status === 404
// What the person typed was refused (a wrong password, one that's too easy to guess), so the
// field it came from is the one to mark.
export const isTheirAnswer = (e: unknown): boolean =>
  e instanceof Refused && (e.status === 400 || e.status === 401)

// The Edge Functions hold what the app must never have: the secret key (join), the key that
// sends email (workspace, clash-emails) and the key to Claude (duet). The app asks them, and when they refuse
// they answer with a sentence.
async function callFunction<T>(
  name: 'join' | 'workspace' | 'duet' | 'github' | 'granola' | 'drive' | 'clash-emails',
  body: Record<string, unknown>
): Promise<T> {
  const { data, error } = await supabase.functions.invoke(name, { body })
  if (!error) return data as T
  if (error instanceof FunctionsHttpError) {
    const reply = await error.context.json().catch(() => null)
    throw new Refused(
      typeof reply?.error === 'string' ? reply.error : SOMETHING_WRONG,
      error.context.status,
      typeof reply?.why === 'string' ? reply.why : undefined
    )
  }
  if (error instanceof FunctionsFetchError) throw new Error(CANT_REACH)
  throw new Error(SOMETHING_WRONG)
}

// ---- Clash emails ---------------------------------------------------------------
// Built and kept off (Keller, Dec 8, UX audit fix 8): the database owes the person whose decision a
// clash goes against one email, and every open app asks whether one is due in its person's projects.
// Only when one is does it ask the clash-emails function, which sends what's due (app/clash-emails.ts).

/** How many clash emails are due in your projects: 0 while they're off, or when it can't be read. */
export async function clashEmailsWaiting(): Promise<number> {
  const { data, error } = await supabase.rpc('clash_emails_waiting')
  if (error) return 0
  return typeof data === 'number' ? data : 0
}

/** Asks the clash-emails function to send what's due, and answers how many went. */
export async function sendClashEmails(): Promise<number> {
  const { sent } = await callFunction<{ sent?: number }>('clash-emails', {})
  return typeof sent === 'number' ? sent : 0
}

// ---- GitHub -------------------------------------------------------------------
// Public repos linked to projects, and their pull requests and branches. Whyspace only reads
// GitHub: the github Edge Function signs people in there, checks a repo is public before linking
// it, and saves what GitHub sends. The access rules decide who sees it: everyone in the project.

export type GitHubRows = {
  accounts: Tables<'github_accounts'>[]
  installs: Tables<'github_installs'>[]
  repos: Tables<'project_repos'>[]
  work: Tables<'github_work'>[]
}

const NO_GITHUB: GitHubRows = { accounts: [], installs: [], repos: [], work: [] }

// Loads beside the rest, and never stops the app from opening: until the database has the GitHub
// tables, or when they can't be read, there's simply nothing from GitHub.
export async function loadGitHubRows(): Promise<GitHubRows> {
  const [accounts, installs, repos, work] = await Promise.all([
    supabase.from('github_accounts').select('*'),
    supabase.from('github_installs').select('*'),
    every(() => supabase.from('project_repos').select('*').order('linked_at')),
    // The newest 500 are plenty for every place that shows them.
    supabase.from('github_work').select('*').order('last_at', { ascending: false }).limit(500)
  ])
  const failed = [accounts, installs, repos, work].find((q) => q.error)?.error
  if (failed) {
    console.warn('GitHub rows did not load', failed.message)
    return NO_GITHUB
  }
  return {
    accounts: accounts.data ?? [],
    installs: installs.data ?? [],
    repos: repos.data ?? [],
    work: work.data ?? []
  }
}

// Where GitHub's own pages are opened: in the browser, which comes back to app.whyspace.app/github.
export async function startGitHub(input: {
  kind: 'connect' | 'install'
  workspaceId?: string | null
  back?: string
  targetId?: number | null
}): Promise<string> {
  const { url } = await callFunction<{ url: string }>('github', {
    action: 'start',
    kind: input.kind,
    workspace_id: input.workspaceId ?? null,
    back: input.back ?? (platform.kind === 'web' ? undefined : 'desktop'),
    target_id: input.targetId ?? null
  })
  return url
}

export type GitHubFinish = {
  result: 'connected' | 'installed' | 'requested' | 'taken' | 'wrong' | 'expired'
  login?: string
  account?: string | null
  back?: string
  /** Signed in, but Whyspace's App isn't on their own GitHub account yet: GitHub's page to add it. */
  next?: string
}

export function finishGitHub(input: {
  code: string
  state: string
  installationId?: string | null
  setupAction?: string | null
}): Promise<GitHubFinish> {
  return callFunction<GitHubFinish>('github', {
    action: 'finish',
    code: input.code,
    state: input.state,
    installation_id: input.installationId ?? null,
    setup_action: input.setupAction ?? null
  })
}

export type PickableRepo = {
  id: number
  owner: string
  owner_id?: number
  name: string
  url: string
  description: string | null
  pushed_at: string | null
  linked: boolean
  // false: one of your own repos that Whyspace's GitHub App doesn't read yet, so linking it adds
  // Whyspace on GitHub first.
  installed?: boolean
}

export type FoundRepo =
  | ({ status: 'ok' } & PickableRepo)
  | { status: 'private' | 'missing'; owner: string; name: string }
  | { status: 'not_installed'; owner: string; name: string; owner_id: number; owner_type: string }

// The repos you can link to a project: your own public repos and your organizations'.
export function findRepos(projectId: string): Promise<{ repos: PickableRepo[] }> {
  return callFunction('github', { action: 'repos', project_id: projectId })
}

export class LinkRefused extends Error {
  constructor(
    message: string,
    readonly found: FoundRepo | null
  ) {
    super(message)
  }
}

// Links a public repo to a project and brings in its recent pull requests.
export async function linkRepo(projectId: string, repo: string): Promise<number> {
  const { data, error } = await supabase.functions.invoke('github', {
    body: { action: 'link', project_id: projectId, repo }
  })
  if (!error) return Number((data as { brought?: number })?.brought ?? 0)
  if (error instanceof FunctionsHttpError) {
    const reply = await error.context.json().catch(() => null)
    throw new LinkRefused(
      typeof reply?.error === 'string' ? reply.error : SOMETHING_WRONG,
      reply?.found ?? null
    )
  }
  if (error instanceof FunctionsFetchError) throw new Error(CANT_REACH)
  throw new Error(SOMETHING_WRONG)
}

// Unlinking, or dismissing the note a repo that went private left. Nothing changes on GitHub.
export async function unlinkRepo(id: string): Promise<void> {
  const { error } = await supabase.from('project_repos').delete().eq('id', id)
  fail(error)
}

// Disconnecting your GitHub: your work there stops showing as yours.
export async function disconnectGitHub(meId: string): Promise<void> {
  const { error } = await supabase.from('github_accounts').delete().eq('profile_id', meId)
  fail(error)
}

// Puts a pull request or branch on a thread, or takes it off one (null). Your choice stays: what
// GitHub sends later doesn't change it.
export async function putWorkOnThread(id: string, threadId: string | null): Promise<void> {
  const { error } = await supabase.from('github_work').update({ thread_id: threadId }).eq('id', id)
  fail(error)
}

// Puts a linked repo on a thread, among its artifacts, or onto the project itself (null). Anyone in
// the project moves it.
export async function putRepoOnThread(id: string, threadId: string | null): Promise<void> {
  const { error } = await supabase
    .from('project_repos')
    .update({ thread_id: threadId })
    .eq('id', id)
  fail(error)
}

// ---- Stars ----------------------------------------------------------------------

// Your stars: the artifacts and repos you put first in their thread's row. Only you see them. Until
// the database has them, or when they can't be read, nothing is starred.
export type StarRow = Pick<Tables<'stars'>, 'id' | 'artifact_id' | 'project_repo_id'>

export async function loadStars(): Promise<StarRow[]> {
  const { data, error } = await every(() =>
    supabase.from('stars').select('id, artifact_id, project_repo_id')
  )
  if (error) {
    console.warn('Stars did not load', error.message)
    return []
  }
  return data ?? []
}

export async function addStar(on: { artifactId?: string; repoId?: string }): Promise<void> {
  const { error } = await supabase
    .from('stars')
    .insert({ artifact_id: on.artifactId ?? null, project_repo_id: on.repoId ?? null })
  // Starred already, in another window.
  if (error?.code === '23505') return
  fail(error)
}

export async function removeStar(on: { artifactId?: string; repoId?: string }): Promise<void> {
  const q = supabase.from('stars').delete()
  const { error } = on.artifactId
    ? await q.eq('artifact_id', on.artifactId)
    : await q.eq('project_repo_id', on.repoId ?? '')
  fail(error)
}

// ---- Workspaces ---------------------------------------------------------------

// A new workspace, with you as its owner. Right after creating your account it makes your profile
// too, from the name you gave. Returns the workspace.
export async function createWorkspace(name: string): Promise<string> {
  const { data, error } = await supabase.rpc('create_workspace', { p_name: name.trim() })
  // While it's closed (lib/invite-only.ts) the database lets nobody call it.
  if (error && /permission denied for function/i.test(error.message))
    throw new Error('Creating a workspace is coming soon.')
  fail(error)
  return data!
}

// Only the owner renames the workspace. For anyone else the database changes nothing.
export async function renameWorkspace(id: string, name: string): Promise<void> {
  const { data, error } = await supabase
    .from('workspaces')
    .update({ name: name.trim() })
    .eq('id', id)
    .select('id')
  fail(error)
  if (!data?.length) throw new Error('Only the owner can rename the workspace.')
}

// Only the owner turns AI on or off for the workspace. For anyone else the database changes
// nothing.
export async function setWorkspaceAi(id: string, on: boolean): Promise<void> {
  const { data, error } = await supabase
    .from('workspaces')
    .update({ ai_on: on })
    .eq('id', id)
    .select('id')
  fail(error)
  if (!data?.length) throw new Error('Only the owner can turn AI on or off.')
}

// How many of this month's AI credits each person in the workspace used, most first, with what
// nobody asked for (profileId null). Only the owner sees it (ai_credits_by_person). Settings › Plan
// loads it when the owner opens it.
export async function loadCreditsByPerson(
  workspaceId: string
): Promise<{ profileId: string | null; used: number }[]> {
  const { data, error } = await supabase.rpc('ai_credits_by_person', {
    p_workspace_id: workspaceId
  })
  fail(error)
  return (data ?? []).map((r) => ({ profileId: r.profile_id, used: Number(r.used) }))
}

// Leave a workspace and all its projects. What you decided stays. The owner hands it over first.
export async function leaveWorkspace(workspaceId: string): Promise<void> {
  const { error } = await supabase.rpc('leave_workspace', { p_workspace_id: workspaceId })
  fail(error)
}

// The owner removes someone from the workspace and all its projects. What they decided stays.
export async function removeMember(workspaceId: string, profileId: string): Promise<void> {
  const { error } = await supabase.rpc('remove_member', {
    p_workspace_id: workspaceId,
    p_profile_id: profileId
  })
  fail(error)
}

// The owner makes someone with limited access a member. They join every project.
export async function makeMember(workspaceId: string, profileId: string): Promise<void> {
  const { error } = await supabase.rpc('make_member', {
    p_workspace_id: workspaceId,
    p_profile_id: profileId
  })
  fail(error)
}

// The owner limits a member to one project. They leave the others, and what they decided stays.
export async function limitMember(
  workspaceId: string,
  profileId: string,
  projectId: string
): Promise<void> {
  const { error } = await supabase.rpc('limit_member', {
    p_workspace_id: workspaceId,
    p_profile_id: profileId,
    p_project_id: projectId
  })
  fail(error)
}

// The owner hands the workspace to another member, who becomes its owner and gets an email.
export async function handOverWorkspace(workspaceId: string, profileId: string): Promise<void> {
  await callFunction('workspace', {
    action: 'hand-over',
    workspace_id: workspaceId,
    profile_id: profileId
  })
}

// The owner deletes the workspace. Its projects, decisions and files go with it, and everyone
// in it gets an email.
export async function deleteWorkspace(workspaceId: string): Promise<void> {
  await callFunction('workspace', { action: 'delete', workspace_id: workspaceId })
}

// A member of the workspace adds someone with limited access to one more project.
export async function addProjectMember(projectId: string, profileId: string): Promise<void> {
  const { error } = await supabase.rpc('add_project_member', {
    p_project_id: projectId,
    p_profile_id: profileId
  })
  fail(error)
}

// A member of the workspace takes someone with limited access out of a project, or someone with
// limited access leaves one. Their last project takes them out of the workspace too. What they
// decided stays.
export async function removeProjectMember(projectId: string, profileId: string): Promise<void> {
  const { error } = await supabase.rpc('remove_project_member', {
    p_project_id: projectId,
    p_profile_id: profileId
  })
  fail(error)
}

// ---- Invites ------------------------------------------------------------------

// What happened to each address: an invite email went out, the person already had limited access
// and went straight into the project, or it didn't work, with the reason.
export type InviteResult = { email: string; status: 'sent' | 'added' | 'failed'; error?: string }

// Any member invites people by email: to the whole workspace, as members, or to one project,
// with limited access. The workspace Edge Function sends each address a link that lets them
// straight in.
export async function sendInvites(
  workspaceId: string,
  emails: string[],
  projectId: string | null
): Promise<InviteResult[]> {
  const { results } = await callFunction<{ results: InviteResult[] }>('workspace', {
    action: 'invite',
    workspace_id: workspaceId,
    emails,
    project_id: projectId
  })
  return results
}

// Whoever sent an invite, or the owner, cancels it. Its link stops working.
export async function cancelInvite(inviteId: string): Promise<void> {
  const { error } = await supabase.rpc('cancel_invite', { p_invite_id: inviteId })
  fail(error)
}

// An invite sent to your email that you haven't used yet. They come with everything else
// (loadWorkspaceRows).
export type MyInvite = Database['public']['Functions']['my_invites']['Returns'][number]

// Uses an invite sent to your email: one of those (its id) or the link in the email (its code).
// Returns the workspace it lets you into.
export async function acceptMyInvite(invite: { id: string } | { code: string }): Promise<string> {
  const { data, error } = await supabase.rpc(
    'accept_my_invite',
    'id' in invite ? { p_invite_id: invite.id } : { p_code: invite.code }
  )
  fail(error)
  return data!
}

export type InvitePreview = {
  email: string
  name: string | null
  title: string | null
  has_account: boolean
  workspace_id: string
  workspace_name: string
  project_id: string | null
  project_name: string | null
  invited_by_name: string | null
  expires_at: string
}

// What an invite link is for, before you sign in. Null when it's used or has expired.
export async function previewInvite(code: string): Promise<InvitePreview | null> {
  try {
    const { invite } = await callFunction<{ invite: InvitePreview }>('join', {
      action: 'preview',
      code
    })
    return invite
  } catch (e) {
    if (isGone(e)) return null
    throw e
  }
}

// Makes the account for an invite's email, with the name and password chosen on Create your
// account, and nothing more: the invite waits in the app until they take it (Keller, Dec 10).
// An email that already has an account signs in instead. Sign in with the same email and password after.
export async function createInvitedAccount(
  code: string,
  name: string,
  password: string
): Promise<{ email: string }> {
  return callFunction('join', { action: 'account', code, name, password })
}

// ---- Your account ---------------------------------------------------------------

// Where the link in an account email lands: the web app, since the desktop app has no address
// of its own. A link only lands where Supabase allows it: its Site URL, https://app.whyspace.app,
// and anything in its Redirect URLs. Otherwise Supabase sends it to the Site URL. What comes
// after the ? says what the link was for, and lib/links.ts reads it when the app opens. A link
// the desktop app asked for says so (app=desktop), and the web app hands it back to the desktop
// app (screens/open-in-app.tsx), which signs in with it.
function landing(query: Record<string, string | undefined> = {}): string {
  const origin = platform.kind === 'web' ? window.location.origin : WEB_APP_URL
  const params = new URLSearchParams()
  if (platform.kind === 'desktop') params.set('app', 'desktop')
  for (const [key, value] of Object.entries(query)) if (value) params.set(key, value)
  const rest = params.toString()
  return rest ? `${origin}/?${rest}` : origin
}

// Thrown by signUp when the email already has an account, so the screen can offer signing in.
export class AccountExists extends Error {
  constructor() {
    super('This email already has an account. Sign in instead.')
  }
}

// Creates your account. Supabase emails a link to confirm the address, which opens the web app
// signed in. These throw Supabase's own error, whose code says what went wrong.
export async function signUp(input: {
  name: string
  email: string
  password: string
}): Promise<void> {
  const { data, error } = await supabase.auth.signUp({
    email: input.email.trim(),
    password: input.password,
    options: {
      data: { name: input.name.trim() },
      emailRedirectTo: landing({ link: 'confirm' })
    }
  })
  if (error) throw error
  // Supabase answers as if it worked when the email is taken, with an account nobody can sign
  // in to (it has no identities), and sends nothing. Saying so beats waiting for an email.
  if (data.user && data.user.identities?.length === 0) throw new AccountExists()
}

export async function resendConfirmation(email: string): Promise<void> {
  const { error } = await supabase.auth.resend({
    type: 'signup',
    email: email.trim(),
    options: { emailRedirectTo: landing({ link: 'confirm' }) }
  })
  if (error) throw error
}

export async function signIn(email: string, password: string): Promise<void> {
  const { error } = await supabase.auth.signInWithPassword({ email: email.trim(), password })
  if (error) throw error
}

// Signs out of this app or browser only. Supabase's own default ends every session the account
// has, and each AI tool you connected holds one of them, so Claude and ChatGPT would have to
// connect again. Disconnecting a tool is Settings › Connectors (disconnectTool).
export async function signOut(): Promise<void> {
  const { error } = await supabase.auth.signOut({ scope: 'local' })
  fail(error)
}

// Forgot your password: Supabase emails a link that opens the web app on Choose a new password
// (App.tsx), with a one-time key after the # (the Reset password template in Supabase,
// supabase/templates). The key is only spent when the new password is saved (redeemResetKey), so a
// mail scanner opening the link first spends nothing. Asked for from the desktop app, the password
// is still chosen in the browser, and the desktop app signs in with it after.
export async function sendResetLink(email: string): Promise<void> {
  const { error } = await supabase.auth.resetPasswordForEmail(email.trim(), {
    redirectTo: landing({ link: platform.kind === 'desktop' ? 'reset' : undefined })
  })
  if (error) throw error
}

// Spends the reset email's key, which signs in to save the new password. Supabase's own error
// says when the key was used or has expired (code otp_expired).
export async function redeemResetKey(tokenHash: string): Promise<void> {
  const { error } = await supabase.auth.verifyOtp({ token_hash: tokenHash, type: 'recovery' })
  if (error) throw error
}

// Saves the new password, and gives back the email it's for.
export async function setNewPassword(password: string): Promise<string | undefined> {
  const { data, error } = await supabase.auth.updateUser({ password })
  if (error) throw error
  return data.user?.email ?? undefined
}

// Changes the email you sign in with. Supabase emails the new address a link, and nothing
// changes until it's opened. Then the database moves your profile to the new address too.
export async function changeEmail(email: string): Promise<void> {
  const { error } = await supabase.auth.updateUser(
    { email: email.trim() },
    { emailRedirectTo: landing({ link: 'email' }) }
  )
  if (error) throw error
}

// ---- The practice account ------------------------------------------------------

/** Who you are, from your real account, to start the practice account with (lib/practice.ts): your profile and
 * settings, the workspace you're in as one of your own, and its AI credits, so Bobbin's box looks as it does. */
export async function practiceSeed(workspaceId: string, photo?: string): Promise<PracticeSeed> {
  const { data: auth, error: authError } = await supabase.auth.getUser()
  fail(authError)
  const user = auth.user
  if (!user) throw new Error('Sign in first.')
  const [profile, workspace, credits] = await Promise.all([
    supabase
      .from('profiles')
      .select('id, user_id, name, email, title, avatar_path')
      .eq('user_id', user.id)
      .single(),
    supabase.from('workspaces').select('id, name, owner_id, ai_on').eq('id', workspaceId).single(),
    loadAiCredits()
  ])
  fail(profile.error)
  fail(workspace.error)
  if (!profile.data || !workspace.data) throw new Error('Your account could not be read.')
  const settings = await supabase
    .from('member_settings')
    .select(
      'profile_id, duet_level, duet_answers_in_slack, duet_asks_to_log, email_decisions_to_confirm, email_updates_to_make, email_clashes, email_meeting_invites, email_mentions'
    )
    .eq('profile_id', profile.data.id)
    .maybeSingle()
  return {
    userId: user.id,
    email: user.email ?? '',
    profile: profile.data,
    workspace: workspace.data,
    settings: settings.data,
    credits: credits?.find((c) => c.workspace_id === workspaceId) ?? null,
    photo
  }
}
