// Everything the screens read and write. The database's access rules decide
// what comes back, so these queries never filter by "is this person allowed".
import { FunctionsFetchError, FunctionsHttpError } from '@supabase/supabase-js'
import { supabase } from './supabase'
import type { Database, Tables } from './database.types'

export type DecisionState = Database['public']['Enums']['decision_state']
export type SourceKind = Database['public']['Enums']['source_kind']

export type Profile = Pick<Tables<'profiles'>, 'id' | 'name' | 'title' | 'email'>
export type Project = Pick<Tables<'projects'>, 'id' | 'name' | 'brief'> & { workspace: string }
export type Thread = Pick<Tables<'threads'>, 'id' | 'name'>
export type Source = Pick<
  Tables<'decision_sources'>,
  'id' | 'kind' | 'label' | 'tool' | 'quote' | 'url'
>
export type Decision = Pick<
  Tables<'decisions'>,
  'id' | 'title' | 'why' | 'state' | 'decided_at' | 'author_id' | 'thread_id' | 'replaces_id'
> & { sources: Source[] }
export type Clash = Pick<Tables<'clashes'>, 'id' | 'decision_id' | 'clashes_with_id' | 'note'>

export type ProjectData = {
  threads: Thread[]
  decisions: Decision[]
  members: Profile[]
  clashes: Clash[]
}

// How each kind of source reads in the app, in the order the log form offers them.
export const SOURCE_KINDS: { kind: SourceKind; label: string }[] = [
  { kind: 'meeting', label: 'Meeting' },
  { kind: 'chat', label: 'Chat' },
  { kind: 'doc', label: 'Doc' },
  { kind: 'research', label: 'Research' },
  { kind: 'test', label: 'Test' },
  { kind: 'clip', label: 'Clip' },
  { kind: 'feedback', label: 'Feedback' }
]

export const sourceKindLabel = (kind: SourceKind): string =>
  SOURCE_KINDS.find((k) => k.kind === kind)?.label ?? kind

export const BUCKET = 'decision-files'
export const MAX_FILES = 3
export const MAX_FILE_BYTES = 10 * 1024 * 1024
export const FILE_TYPES = ['image/png', 'image/jpeg', 'image/gif', 'image/webp', 'application/pdf']

function fail(error: { message: string } | null): void {
  if (error) throw new Error(error.message)
}

// The sentence to show a person when something they tried didn't work.
export function errorText(e: unknown): string {
  if (e instanceof Error && e.message) {
    if (/failed to fetch|network/i.test(e.message)) {
      return "Can't reach Whyspace. Check your internet connection."
    }
    return e.message
  }
  return 'Something went wrong. Try again in a moment.'
}

export async function loadMe(userId: string): Promise<Profile | null> {
  const { data, error } = await supabase
    .from('profiles')
    .select('id, name, title, email')
    .eq('user_id', userId)
    .maybeSingle()
  fail(error)
  return data
}

export async function loadProjects(): Promise<Project[]> {
  const { data, error } = await supabase
    .from('projects')
    .select('id, name, brief, workspaces(name)')
    .order('created_at')
  fail(error)
  return (data ?? []).map((p) => ({
    id: p.id,
    name: p.name,
    brief: p.brief,
    workspace: p.workspaces?.name ?? ''
  }))
}

export async function loadProjectData(projectId: string): Promise<ProjectData> {
  const [threads, decisions, members, clashes] = await Promise.all([
    supabase.from('threads').select('id, name').eq('project_id', projectId).order('position'),
    supabase
      .from('decisions')
      .select(
        'id, title, why, state, decided_at, author_id, thread_id, replaces_id, decision_sources(id, kind, label, tool, quote, url)'
      )
      .eq('project_id', projectId)
      .order('decided_at', { ascending: false }),
    supabase
      .from('project_members')
      .select('profiles(id, name, title, email)')
      .eq('project_id', projectId),
    supabase
      .from('clashes')
      .select('id, decision_id, clashes_with_id, note')
      .eq('project_id', projectId)
      .eq('state', 'open')
  ])
  fail(threads.error)
  fail(decisions.error)
  fail(members.error)
  fail(clashes.error)

  return {
    threads: threads.data ?? [],
    decisions: (decisions.data ?? []).map(({ decision_sources, ...d }) => ({
      ...d,
      sources: decision_sources
    })),
    members: (members.data ?? []).flatMap((m) => (m.profiles ? [m.profiles] : [])),
    clashes: clashes.data ?? []
  }
}

export type NewDecision = {
  projectId: string
  threadId: string | null
  title: string
  why: string
  state: DecisionState
  source: { kind: SourceKind; label: string } | null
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
      state: input.state
    })
    .select('id')
    .single()
  fail(error)
  const id = data!.id

  if (input.source && input.source.label.trim()) {
    const { error: sourceError } = await supabase
      .from('decision_sources')
      .insert({ decision_id: id, kind: input.source.kind, label: input.source.label.trim() })
    fail(sourceError)
  }
  return id
}

const safeName = (name: string): string =>
  name
    .normalize('NFKD')
    .replace(/[^\w.-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80) || 'file'

// Uploads up to three files to <project>/<decision>/. Returns the names that failed.
export async function attachFiles(
  projectId: string,
  decisionId: string,
  files: File[]
): Promise<string[]> {
  const failed: string[] = []
  for (const [i, file] of files.slice(0, MAX_FILES).entries()) {
    const path = `${projectId}/${decisionId}/${i + 1}-${safeName(file.name)}`
    const { error } = await supabase.storage
      .from(BUCKET)
      .upload(path, file, { contentType: file.type, upsert: false })
    if (error) failed.push(file.name)
  }
  return failed
}

export type StoredFile = { name: string; path: string; size: number | null }

export async function listFiles(projectId: string, decisionId: string): Promise<StoredFile[]> {
  const folder = `${projectId}/${decisionId}`
  const { data, error } = await supabase.storage.from(BUCKET).list(folder, { limit: MAX_FILES })
  fail(error)
  return (data ?? []).map((f) => ({
    name: f.name.replace(/^\d+-/, ''),
    path: `${folder}/${f.name}`,
    size: typeof f.metadata?.size === 'number' ? f.metadata.size : null
  }))
}

// False once a decision is deleted, so a decision opened from a list loaded earlier
// can say it's gone instead of showing what used to be there.
export async function decisionExists(decisionId: string): Promise<boolean> {
  const { data, error } = await supabase
    .from('decisions')
    .select('id')
    .eq('id', decisionId)
    .maybeSingle()
  fail(error)
  return data !== null
}

// A link that works for 10 minutes, for opening a file in the browser.
export async function fileLink(path: string): Promise<string> {
  const { data, error } = await supabase.storage.from(BUCKET).createSignedUrl(path, 600)
  fail(error)
  return data!.signedUrl
}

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
