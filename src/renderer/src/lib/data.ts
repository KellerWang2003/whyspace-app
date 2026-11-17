// Everything the screens read and write. The database's access rules decide
// what comes back, so these queries never filter by "is this person allowed".
import { FunctionsFetchError, FunctionsHttpError } from '@supabase/supabase-js'
import { sentence } from './format'
import { platform } from './platform'
import { WEB_APP_URL } from './router'
import { projectUrl, supabase } from './supabase'
import type { Database, Tables } from './database.types'

type Enums = Database['public']['Enums']
export type DecisionState = Enums['decision_state']
export type KnotState = Enums['knot_state']
export type KnotPriority = Enums['knot_priority']
export type MarkColor = Enums['mark_color']
export type ThreadColor = Enums['thread_color']
export type ArtifactKindRow = Enums['artifact_kind']
export type ClashAnswer = Enums['clash_answer']
export type ViewsPage = Enums['views_page']

function fail(error: { message: string } | null): void {
  if (error) throw new Error(error.message)
}

// The sentence to show a person when something they tried didn't work.
export function errorText(e: unknown): string {
  if (e instanceof Error && e.message) {
    if (/failed to fetch|network/i.test(e.message)) {
      return "Can't reach Whyspace. Check your internet connection."
    }
    if (/row-level security|permission denied/i.test(e.message)) {
      return "You can't change that. Only the person it belongs to can."
    }
    return e.message
  }
  return 'Something went wrong. Try again in a moment.'
}

// Everything the app shows, in one go. Every query is scoped by the access rules:
// projects you're a member of, the people in them, and what's in those projects.
// Chats and your chats with your Duet load beside it (loadChatRows, loadDuetRows).
export async function loadWorkspaceRows() {
  const q = await Promise.all([
    supabase.from('workspaces').select('id, name'),
    supabase.from('profiles').select('id, user_id, name, email, title, avatar_path'),
    supabase
      .from('projects')
      .select('id, workspace_id, name, brief, created_at, icon, color, cover_path, archived_at')
      .order('created_at'),
    supabase
      .from('project_members')
      .select('project_id, profile_id, joined_at, pinned, last_seen_at'),
    supabase
      .from('threads')
      .select('id, project_id, name, position, color, icon, intent, archived_at')
      .order('position'),
    supabase.from('hidden_threads').select('thread_id'),
    supabase
      .from('decisions')
      .select(
        'id, project_id, thread_id, title, why, state, author_id, replaces_id, decided_at, created_at, updated_at, confirmed_by, confirmed_at, logged_by_tool, tool_chat_id, decide_by, withdrawn_at'
      )
      .order('decided_at'),
    supabase
      .from('decision_sources')
      .select('id, decision_id, kind, label, tool, quote, url, artifact_id, created_at')
      .order('created_at'),
    supabase
      .from('decision_options')
      .select('id, decision_id, title, why_not, position')
      .order('position'),
    supabase
      .from('decision_replies')
      .select('id, decision_id, author_id, body, created_at')
      .order('created_at'),
    supabase.from('decision_links').select('decision_id, follows_id'),
    supabase.from('decision_deciders').select('decision_id, profile_id'),
    supabase.from('decision_artifacts').select('decision_id, artifact_id, knot_id'),
    supabase
      .from('clashes')
      .select(
        'id, project_id, decision_id, clashes_with_id, note, state, raised_by, answer, answer_note, answered_by, answered_at, created_at'
      ),
    supabase
      .from('knots')
      .select(
        'id, project_id, thread_id, decision_id, title, description, state, priority, assignee_id, created_by, due_on, tied_at, prompt, tool, is_update, created_at, updated_at'
      )
      .order('created_at'),
    supabase.from('knot_assignees').select('knot_id, profile_id'),
    supabase
      .from('knot_comments')
      .select('id, knot_id, author_id, body, created_at')
      .order('created_at'),
    supabase.from('knot_links').select('knot_id, decision_id, meeting_id, artifact_id'),
    supabase
      .from('artifacts')
      .select(
        'id, project_id, thread_id, name, kind, source, location, url, file_path, body, summary, version, owner_id, added_by, created_at, updated_at'
      )
      .order('created_at'),
    supabase
      .from('meetings')
      .select('id, project_id, title, agenda, starts_at, ends_at, repeats, host_id')
      .order('starts_at'),
    supabase.from('meeting_attendees').select('meeting_id, profile_id, response'),
    supabase.from('milestones').select('id, project_id, name, due_on, done_at').order('due_on'),
    supabase
      .from('notices')
      .select(
        'id, project_id, recipient_id, sender_id, by_whyspace, kind, need, summary, body, source, touches, choices, decision_id, knot_id, meeting_id, read_at, done_at, created_at'
      )
      .order('created_at', { ascending: false }),
    supabase
      .from('notice_artifacts')
      .select('notice_id, artifact_id, context, position')
      .order('position'),
    supabase
      .from('skipped_needs')
      .select('id, decision_id, knot_id, notice_id, duet_action_id, skipped_at'),
    supabase
      .from('activity')
      .select(
        'id, project_id, profile_id, thread_id, artifact_id, doing, tool, tool_doing, state, started_at, updated_at'
      ),
    supabase
      .from('summaries')
      .select('id, project_id, thread_id, profile_id, kind, body, written_at')
      .order('written_at'),
    supabase
      .from('saved_views')
      .select('id, project_id, page, name, filters, sort_key, sort_desc, locked, position')
      .order('position'),
    supabase
      .from('member_settings')
      .select(
        'profile_id, duet_level, duet_answers_in_slack, email_decisions_to_confirm, email_updates_to_make, email_clashes, email_meeting_invites, email_mentions'
      ),
    supabase.from('tool_chats').select('id, tool, title, started_at, last_logged_at, reviewed_at'),
    supabase
      .from('duet_actions')
      .select(
        'id, project_id, owner_id, teammate_id, kind, summary, question, decision_id, thread_id, touches_decision_id, save_as, saved_decision_id, sure, where_said, answer, answered_at, happened_at'
      )
      .order('happened_at')
  ])
  for (const r of q) fail(r.error)
  const [
    workspaces,
    profiles,
    projects,
    members,
    threads,
    hiddenThreads,
    decisions,
    sources,
    options,
    replies,
    links,
    deciders,
    reach,
    clashes,
    knots,
    knotAssignees,
    knotComments,
    knotLinks,
    artifacts,
    meetings,
    attendees,
    milestones,
    notices,
    noticeArtifacts,
    skipped,
    activity,
    summaries,
    savedViews,
    settings,
    toolChats,
    duetActions
  ] = q
  // Kept for Today's look at what AI tools logged since this load (toolChatNews, below).
  loadedToolNews = toolNews(toolChats.data ?? [])
  return {
    workspaces: workspaces.data ?? [],
    profiles: profiles.data ?? [],
    projects: projects.data ?? [],
    members: members.data ?? [],
    threads: threads.data ?? [],
    hiddenThreads: hiddenThreads.data ?? [],
    decisions: decisions.data ?? [],
    sources: sources.data ?? [],
    options: options.data ?? [],
    replies: replies.data ?? [],
    links: links.data ?? [],
    deciders: deciders.data ?? [],
    reach: reach.data ?? [],
    clashes: clashes.data ?? [],
    knots: knots.data ?? [],
    knotAssignees: knotAssignees.data ?? [],
    knotComments: knotComments.data ?? [],
    knotLinks: knotLinks.data ?? [],
    artifacts: artifacts.data ?? [],
    meetings: meetings.data ?? [],
    attendees: attendees.data ?? [],
    milestones: milestones.data ?? [],
    notices: notices.data ?? [],
    noticeArtifacts: noticeArtifacts.data ?? [],
    skipped: skipped.data ?? [],
    activity: activity.data ?? [],
    summaries: summaries.data ?? [],
    savedViews: savedViews.data ?? [],
    settings: settings.data ?? [],
    toolChats: toolChats.data ?? [],
    duetActions: duetActions.data ?? []
  }
}

export type WorkspaceRows = Awaited<ReturnType<typeof loadWorkspaceRows>>

// Links to private files (profile photos, project covers) that work for an hour.
export async function signedLinks(
  bucket: string,
  paths: string[]
): Promise<Record<string, string>> {
  if (!paths.length) return {}
  const { data, error } = await supabase.storage.from(bucket).createSignedUrls(paths, 3600)
  fail(error)
  const links: Record<string, string> = {}
  for (const item of data ?? []) if (item.path && item.signedUrl) links[item.path] = item.signedUrl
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
  return id
}

// Only the person a decision belongs to can change or confirm it. The why can come later, and
// confirming a decision that has none can take the why with it. The database writes who confirmed
// it and when.
export async function confirmDecision(id: string, why?: string): Promise<void> {
  const { error } = await supabase
    .from('decisions')
    .update({ state: 'confirmed', ...(why?.trim() && { why: why.trim() }) })
    .eq('id', id)
  fail(error)
  await tellAskers(id)
}

// Teammates who asked your Duet something this decision answers hear it once you confirm it: your
// Duet replies under their question, in the chat they asked in. A question asked outside Whyspace
// has no chat here. Until the Duet runs on its own, the app writes this reply for it.
async function tellAskers(decisionId: string): Promise<void> {
  const waiting = await supabase
    .from('duet_actions')
    .select('id')
    .eq('kind', 'asked')
    .eq('decision_id', decisionId)
    .is('answer', null)
  fail(waiting.error)
  const asks = (waiting.data ?? []).map((a) => a.id)
  if (!asks.length) return
  const [decision, asked] = await Promise.all([
    supabase.from('decisions').select('id, title, state').eq('id', decisionId),
    supabase.from('chat_messages').select('id, chat_id').in('duet_action_id', asks)
  ])
  fail(decision.error)
  fail(asked.error)
  const d = decision.data?.[0]
  const questions = asked.data ?? []
  if (!d || d.state !== 'confirmed' || !questions.length) return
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

export async function unconfirmDecision(id: string): Promise<void> {
  const { error } = await supabase.from('decisions').update({ state: 'inferred' }).eq('id', id)
  fail(error)
}

export async function updateDecision(
  id: string,
  patch: Partial<{ title: string; why: string | null; thread_id: string | null }>
): Promise<void> {
  const { error } = await supabase.from('decisions').update(patch).eq('id', id)
  fail(error)
}

// Takes a decision of yours out of every list, like a guess an AI tool logged that wasn't one.
// It stays in the database as withdrawn, so `restoreDecision` can bring it back.
export async function withdrawDecision(id: string): Promise<void> {
  const { error } = await supabase
    .from('decisions')
    .update({ withdrawn_at: new Date().toISOString() })
    .eq('id', id)
  fail(error)
}

export async function restoreDecision(id: string): Promise<void> {
  const { error } = await supabase.from('decisions').update({ withdrawn_at: null }).eq('id', id)
  fail(error)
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

// Everyone else on a knot besides the person it's on (assignee_id).
export async function setKnotAssignees(
  knotId: string,
  projectId: string,
  ids: string[]
): Promise<void> {
  const { error: cleared } = await supabase.from('knot_assignees').delete().eq('knot_id', knotId)
  fail(cleared)
  if (!ids.length) return
  const { error } = await supabase
    .from('knot_assignees')
    .insert(ids.map((profile_id) => ({ knot_id: knotId, project_id: projectId, profile_id })))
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
export async function deleteArtifact(id: string, filePath?: string): Promise<void> {
  if (filePath) {
    const { error: fileError } = await supabase.storage.from('artifact-files').remove([filePath])
    fail(fileError)
  }
  const { error } = await supabase.from('artifacts').delete().eq('id', id)
  fail(error)
}

// A stored file opens through a link that works for an hour.
export async function fileLink(filePath: string): Promise<string> {
  const links = await signedLinks('artifact-files', [filePath])
  const link = links[filePath]
  if (!link) throw new Error('That file isn’t there anymore.')
  return link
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

// A project's cover, the picture on its card in All projects. It goes in the project's folder of
// the project-covers store, where everyone in the project sees it and can change it. A project
// keeps one: the picture it replaces is removed.
export async function uploadCover(projectId: string, file: File): Promise<void> {
  const before = await coverPath(projectId)
  const path = await storePicture('project-covers', projectId, file)
  const { error } = await supabase.from('projects').update({ cover_path: path }).eq('id', projectId)
  if (error) await dropPicture('project-covers', path)
  fail(error)
  await dropPicture('project-covers', before)
}

// Back to the painted cover.
export async function removeCover(projectId: string): Promise<void> {
  const before = await coverPath(projectId)
  const { error } = await supabase.from('projects').update({ cover_path: null }).eq('id', projectId)
  fail(error)
  await dropPicture('project-covers', before)
}

async function coverPath(projectId: string): Promise<string | null> {
  const { data, error } = await supabase
    .from('projects')
    .select('cover_path')
    .eq('id', projectId)
    .maybeSingle()
  fail(error)
  return data?.cover_path ?? null
}

// Your own pin and last visit; nobody else's.
export async function setProjectPinned(
  projectId: string,
  meId: string,
  pinned: boolean
): Promise<void> {
  const { error } = await supabase
    .from('project_members')
    .update({ pinned })
    .eq('project_id', projectId)
    .eq('profile_id', meId)
  fail(error)
}

export async function markProjectSeen(projectId: string, meId: string): Promise<void> {
  const { error } = await supabase
    .from('project_members')
    .update({ last_seen_at: new Date().toISOString() })
    .eq('project_id', projectId)
    .eq('profile_id', meId)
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

export async function skipNeed(target: SkipTarget): Promise<void> {
  const { error } = await supabase.from('skipped_needs').insert(target)
  fail(error)
}

export async function unskipNeed(id: string): Promise<void> {
  const { error } = await supabase.from('skipped_needs').delete().eq('id', id)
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

export async function answerMeeting(
  meetingId: string,
  meId: string,
  response: 'accepted' | 'declined'
): Promise<void> {
  const { error } = await supabase
    .from('meeting_attendees')
    .update({ response, responded_at: new Date().toISOString() })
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

// Your chats: DMs and groups, who is in them, the threads they talk about and what was said.
// Only a chat's members see it, and a note to yourself comes back only to you.
export async function loadChatRows() {
  const q = await Promise.all([
    supabase.from('chats').select('id, kind, name, created_by, created_at').order('created_at'),
    supabase.from('chat_members').select('chat_id, profile_id, joined_at, last_read_at'),
    supabase.from('chat_threads').select('chat_id, thread_id, linked_at').order('linked_at'),
    supabase
      .from('chat_messages')
      .select(
        'id, chat_id, author_id, by_duet, body, quote_id, reply_to_id, answered_from_id, sure, caught_decision_id, clash_id, duet_action_id, only_for_author, created_at, edited_at'
      )
      .order('created_at'),
    supabase
      .from('chat_message_decisions')
      .select('message_id, decision_id, position')
      .order('position')
  ])
  for (const r of q) fail(r.error)
  const [chats, members, threads, messages, cards] = q
  return {
    chats: chats.data ?? [],
    members: members.data ?? [],
    threads: threads.data ?? [],
    messages: messages.data ?? [],
    cards: cards.data ?? []
  }
}

export type ChatRows = Awaited<ReturnType<typeof loadChatRows>>

export type NewChatMessage = {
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

// One person and no name opens your DM with them (the one you have, if any). Anything else
// starts a group, linked to the threads it talks about. Returns the chat's id.
export async function startChat(
  people: string[],
  name?: string,
  threadIds?: string[]
): Promise<string> {
  const { data, error } = await supabase.rpc('start_chat', {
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

// Adds people to a group you're in. The access rules take only people you share a project with.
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

// Your chats with your Duet, latest first, and what each answer cites. Only you see them.
export async function loadDuetRows() {
  const q = await Promise.all([
    supabase
      .from('duet_chats')
      .select('id, title, created_at, updated_at')
      .order('updated_at', { ascending: false }),
    supabase
      .from('duet_messages')
      .select('id, chat_id, role, body, caught, caught_project_id, created_at')
      .order('created_at'),
    supabase
      .from('duet_message_refs')
      .select('id, message_id, decision_id, artifact_id, position')
      .order('position')
  ])
  for (const r of q) fail(r.error)
  const [chats, messages, refs] = q
  return { chats: chats.data ?? [], messages: messages.data ?? [], refs: refs.data ?? [] }
}

export type DuetRows = Awaited<ReturnType<typeof loadDuetRows>>

// A new chat with your Duet. It has no title of its own: it's named by its first question.
export async function startDuetChat(): Promise<string> {
  const { data, error } = await supabase
    .from('duet_chats')
    .insert({ title: null })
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
    | 'email_decisions_to_confirm'
    | 'email_updates_to_make'
    | 'email_clashes'
    | 'email_meeting_invites'
    | 'email_mentions'
  >
>

// Your own settings: how your Duet answers teammates, and what Whyspace emails you about.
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

export type ConnectedTool = Database['public']['Functions']['my_connected_tools']['Returns'][number]

// The AI tools you connected to Whyspace, like Claude or ChatGPT, under the names the database
// checked (private.tool_name).
export async function connectedTools(): Promise<ConnectedTool[]> {
  const { data, error } = await supabase.rpc('my_connected_tools')
  fail(error)
  return data ?? []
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

// Your chats with AI tools and when each last logged, as one string: the news. Today asks for it
// to tell whether a tool logged something since everything was last loaded
// (app/chat-summary-model.ts).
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

// Puts a chat's summary card away (app/chat-summary.tsx). The database brings it back when the
// same chat logs another decision.
export async function reviewToolChat(id: string): Promise<void> {
  const { error } = await supabase
    .from('tool_chats')
    .update({ reviewed_at: new Date().toISOString() })
    .eq('id', id)
  fail(error)
}

// What an AI tool asks for when it sends someone to the allow page (screens/allow-tool.tsx).
export type ToolRequest = {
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
  return { name: data.client?.name ?? '', backTo: data.redirect_uri }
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

export async function renameWorkspace(id: string, name: string): Promise<void> {
  const { error } = await supabase.from('workspaces').update({ name: name.trim() }).eq('id', id)
  fail(error)
}

export type Hit = Database['public']['Functions']['search_all']['Returns'][number]

// Word search across what you can see: projects, threads, decisions, knots and artifacts.
export async function searchAll(query: string, limit = 30): Promise<Hit[]> {
  const { data, error } = await supabase.rpc('search_all', { p_query: query, p_limit: limit })
  fail(error)
  return data ?? []
}

// ---- Invites ------------------------------------------------------------------

// Any member can invite someone to their project. Returns the code, shown once.
export async function createInvite(projectId: string, email: string): Promise<string> {
  const { data, error } = await supabase.rpc('create_invite', {
    p_project_id: projectId,
    p_email: email
  })
  fail(error)
  return data!
}

export type InvitePreview = {
  email: string
  name: string | null
  title: string | null
  has_account: boolean
  project_name: string
  workspace_name: string
  invited_by_name: string | null
  expires_at: string
}

// The join Edge Function holds the secret key, so the app never needs it.
async function callJoin<T>(body: Record<string, string>): Promise<T> {
  const { data, error } = await supabase.functions.invoke('join', { body })
  if (!error) return data as T
  if (error instanceof FunctionsHttpError) {
    const reply = await error.context.json().catch(() => null)
    throw new Error(reply?.error ?? 'Something went wrong. Try again in a moment.')
  }
  if (error instanceof FunctionsFetchError) {
    throw new Error("Can't reach Whyspace. Check your internet connection.")
  }
  throw new Error(error.message)
}

export async function previewInvite(code: string): Promise<InvitePreview> {
  const { invite } = await callJoin<{ invite: InvitePreview }>({ action: 'preview', code })
  return invite
}

// Creates the account for the invite, then signs in with it.
export async function joinWithInvite(code: string, name: string, password: string): Promise<void> {
  const { email } = await callJoin<{ email: string }>({ action: 'accept', code, name, password })
  const { error } = await supabase.auth.signInWithPassword({ email, password })
  fail(error)
}

export async function signIn(email: string, password: string): Promise<void> {
  const { error } = await supabase.auth.signInWithPassword({ email: email.trim(), password })
  fail(error)
}

export async function signOut(): Promise<void> {
  const { error } = await supabase.auth.signOut()
  fail(error)
}

// Forgot your password: Supabase emails a link that opens the web app, signed in, to choose a new
// password (App.tsx). The desktop app sends people there too, then they sign in with the new
// password. A link only lands where Supabase allows it: its Site URL, https://app.whyspace.app,
// and anything in its Redirect URLs. Otherwise Supabase sends it to the Site URL. These throw
// Supabase's own error, whose code says what went wrong.
export async function sendResetLink(email: string): Promise<void> {
  const redirectTo = platform.kind === 'web' ? window.location.origin : WEB_APP_URL
  const { error } = await supabase.auth.resetPasswordForEmail(email.trim(), { redirectTo })
  if (error) throw error
}

export async function setNewPassword(password: string): Promise<void> {
  const { error } = await supabase.auth.updateUser({ password })
  if (error) throw error
}
