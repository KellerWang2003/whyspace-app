// The connector's tools: list, create and archive projects; create and archive threads; find, get
// and log decisions; answer a clash Whyspace found; find, get, create and update tasks; find,
// get, save and update docs; and say what the tool is working on, for Who's on what. There is no tool that confirms or deletes, and the database turns an
// AI tool away from everything else too.
import type { AuthInfo, CallToolResult } from '@modelcontextprotocol/server'
import { createMcpHandler } from 'mcp-handler'
import { z } from 'zod'
import { APP_URL, CONNECTOR_URL } from './env.js'
import {
  FIELDS,
  INSTRUCTIONS,
  PROBLEMS,
  TEAMS_WORDS,
  TOOLS,
  answerSteps,
  archiveSteps,
  createSteps,
  docSteps,
  nextSteps,
  pictureSteps,
  taskSteps,
  taskUpdateSteps,
  threadArchiveSteps,
  threadSteps,
  workingSteps,
  type Answered,
  type ArtifactSaid,
  type ProjectSaid,
  type TaskSaid,
  type ThreadSaid,
  type WorkingOn
} from './words.js'
import {
  Refusal,
  call,
  checkClash,
  forget,
  workedIn,
  type Checked,
  type ClashFound
} from './whyspace.js'
import { MAX_PICTURES, needsStoring, storePictures, type Pictured } from './pictures.js'
import { INLINE_ICON } from './icon.js'

// An id Whyspace handed out. The database has the last word on whether it is a real one.
const id = z.guid(PROBLEMS.id)

// The pictures a doc's text shows by name (src/pictures.ts).
const pictures = z
  .array(
    z.object({
      name: z
        .string(PROBLEMS.pictureName)
        .trim()
        .min(1, PROBLEMS.pictureName)
        .max(100, PROBLEMS.pictureName)
        .regex(/^[^\s()<>]+$/, PROBLEMS.pictureName)
        .describe(FIELDS.artifact.picture_name),
      svg: z
        .string()
        .max(1_000_000, PROBLEMS.picturesSize)
        .nullish()
        .describe(FIELDS.artifact.picture_svg),
      base64: z
        .string()
        .max(7_000_000, PROBLEMS.picturesSize)
        .nullish()
        .describe(FIELDS.artifact.picture_base64)
    })
  )
  .max(MAX_PICTURES, PROBLEMS.pictures)
  .nullish()
  .describe(FIELDS.artifact.pictures)

type InProject = { id: string; project_id: string } & Record<string, unknown>
type Decision = InProject
type Artifact = InProject & ArtifactSaid

// Each decision and doc goes out with its link in Whyspace, for the tool to hand to the person.
const linkIn =
  (page: 'decisions' | 'artifacts') =>
  <T extends InProject>(item: T): T & { url: string } => ({
    ...item,
    url: `${APP_URL}/#/p/${item.project_id}/${page}/${item.id}`
  })
const withLink = linkIn('decisions')
const withDocLink = linkIn('artifacts')

// A doc an AI tool wrote in its own chat (a Claude artifact, a ChatGPT canvas) is kept as its text, never as a link:
// the link only opens for the person who chatted, so their team could neither read nor edit it (Keller, Nov 24).
const CHAT_HOSTS = ['claude.ai', 'chatgpt.com', 'chat.openai.com']
export const isChatLink = (link: string): boolean => {
  const host = /^https:\/\/([^/?#:]+)/i.exec(link)?.[1]?.toLowerCase() ?? ''
  return CHAT_HOSTS.some((h) => host === h || host.endsWith(`.${h}`))
}

// A project goes out with the link to its Home in Whyspace.
type Project = { id: string } & ProjectSaid & Record<string, unknown>
const withProjectLink = (project: Project): Project & { url: string } => ({
  ...project,
  url: `${APP_URL}/#/p/${project.id}/home`
})

// What list_projects hands over. Each project comes with where it stands, its context doc (UX audit
// fix 9, Dec 8): what the work is for, where it stands and what's still open. It goes between the
// brief and the threads, in the order a project's Home reads, and the projects go between the
// workspaces and the archived ones, since the database's JSON keeps its keys in an order of its own.
type ListedProject = {
  id: string
  name?: string
  workspace?: string
  brief?: string
  where_it_stands?: string
  threads?: unknown[]
} & Record<string, unknown>
type Listed = {
  member?: string
  workspaces?: unknown[]
  projects?: ListedProject[]
  archived?: unknown[]
} & Record<string, unknown>
const inReadingOrder = ({
  id,
  name,
  workspace,
  brief,
  where_it_stands,
  threads,
  ...rest
}: ListedProject): ListedProject => ({
  id,
  name,
  workspace,
  brief,
  where_it_stands,
  threads,
  ...rest
})

// A thread goes out with the link to its page in Whyspace.
type Thread = { id: string; project_id: string } & ThreadSaid & Record<string, unknown>
const withThreadLink = (thread: Thread): Thread & { url: string } => ({
  ...thread,
  url: `${APP_URL}/#/p/${thread.project_id}/t/${thread.id}`
})

// A task goes out with the link to where it shows in Whyspace: its thread's page, or the
// project's Tasks page when it's on the project itself.
type Task = { id: string; project_id: string; thread_id?: string } & TaskSaid &
  Record<string, unknown>
const withTaskLink = (task: Task): Task & { url: string } => ({
  ...task,
  url: task.thread_id
    ? `${APP_URL}/#/p/${task.project_id}/t/${task.thread_id}`
    : `${APP_URL}/#/p/${task.project_id}/tasks`
})

// A day as YYYY-MM-DD, and a real one: 2026-02-30 is turned away here, before the database.
const isDay = (value: string): boolean => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false
  const day = new Date(`${value}T00:00:00Z`)
  return !Number.isNaN(day.getTime()) && day.toISOString().slice(0, 10) === value
}
const day = z.string(PROBLEMS.day).trim().refine(isDay, PROBLEMS.day)

// People on a task, by name: the database finds each one in the project, and says who is in it
// when a name fits nobody.
const person = z.string(PROBLEMS.person).trim().min(1, PROBLEMS.person).max(120, PROBLEMS.person)
const people = z.array(person, PROBLEMS.person).max(10, PROBLEMS.people)

const TASK_ADDS = {
  readOnlyHint: false,
  // Adding a task loses nothing.
  destructiveHint: false,
  // The same task sent again finds the one already there.
  idempotentHint: true,
  openWorldHint: false
}

const TASK_CHANGES = {
  readOnlyHint: false,
  // A task keeps no earlier versions, so a new title, description or due date replaces the old
  // one for good. Nothing deletes a task, and a done one can be opened again.
  destructiveHint: true,
  // The same change sent again changes nothing.
  idempotentHint: true,
  openWorldHint: false
}

// A clash as the tool reads it: how the two clash, the earlier decision with its link, and
// whether the person still has to answer.
const clashFor = (
  projectId: string,
  found: ClashFound
): {
  why: string
  with: Decision & { url: string }
  same_person: boolean
  waiting: boolean
} => ({
  why: found.why,
  with: withLink({
    id: found.with.id,
    project_id: projectId,
    title: found.with.title,
    ...(found.with.why && { why: found.with.why }),
    ...(found.with.thread && { thread: found.with.thread }),
    ...(found.with.by && { decided_by: found.with.by }),
    ...(found.with.on && { decided_on: found.with.on })
  }),
  same_person: found.same_person,
  waiting: found.held
})

// What Whyspace's check adds to an answer: a clash, the question whether it updates a teammate's
// decision, the question whether to write an exception into the person's own rule (Keller, Dec 12),
// or the earlier decision it's now the next version of (Keller, Dec 8).
const checkedFor = (
  projectId: string,
  checked: Checked | null
): {
  clash?: ReturnType<typeof clashFor>
  update?: { why: string; of: Decision & { url: string }; waiting: boolean }
  exception?: {
    why: string
    of: Decision & { url: string }
    would_read?: string
    waiting: boolean
  }
  version?: { number: number; of: Decision & { url: string }; why: string }
} => {
  if (!checked) return {}
  if (checked.found === 'clash') return { clash: clashFor(projectId, checked) }
  if (checked.found === 'update') {
    const { why, with: of, waiting } = clashFor(projectId, checked)
    return { update: { why, of, waiting } }
  }
  if (checked.found === 'exception') {
    const { why, with: of, waiting } = clashFor(projectId, checked)
    return {
      exception: { why, of, ...(checked.together && { would_read: checked.together }), waiting }
    }
  }
  return {
    version: {
      number: checked.into.version,
      of: withLink({ id: checked.into.id, project_id: projectId, title: checked.into.title }),
      why: checked.why
    }
  }
}

const DOC_CHANGES = {
  readOnlyHint: false,
  // Every version is kept, so a save never loses anything.
  destructiveHint: false,
  // The same doc saved twice, or the same text sent again, changes nothing.
  idempotentHint: true,
  openWorldHint: false
}

// A decision is decided the moment it's logged (Dec 2). The database still calls that mark
// Confirmed and still sends who confirmed it, so a tool reads Decided, and nothing on who confirmed.
const MARKS: Record<string, string> = { Confirmed: 'Decided' }
export function inToolWords(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(inToolWords)
  if (!value || typeof value !== 'object') return value
  const out: Record<string, unknown> = {}
  for (const [key, item] of Object.entries(value)) {
    if (key === 'confirmed_by') continue
    out[key] =
      key === 'mark' && typeof item === 'string' ? (MARKS[item] ?? item) : inToolWords(item)
  }
  return out
}

const answer = (result: unknown): CallToolResult => ({
  content: [{ type: 'text', text: JSON.stringify(inToolWords(result)) }]
})

const refuse = (message: string): CallToolResult => ({
  isError: true,
  content: [{ type: 'text', text: message }]
})

type Asker = { token: string; userId: string; clientId: string }

function askerOf(authInfo: AuthInfo | undefined): Asker | null {
  const userId = authInfo?.extra?.userId
  if (!authInfo?.token || typeof userId !== 'string') return null
  return { token: authInfo.token, userId, clientId: authInfo.clientId }
}

// Runs one tool for the member behind the request, and turns Whyspace's refusals into words the
// tool can pass on.
async function run(
  authInfo: AuthInfo | undefined,
  work: (token: string) => Promise<unknown>
): Promise<CallToolResult> {
  const asker = askerOf(authInfo)
  if (!asker) return refuse('Connect Whyspace first.')
  try {
    return answer(await work(asker.token))
  } catch (e) {
    if (!(e instanceof Refusal)) {
      console.error('connector: a tool failed', e)
      return refuse("Whyspace couldn't do that. Try again in a moment.")
    }
    // The member disconnected this tool: check again on the next request, which then asks the
    // tool to connect again.
    if (e.kind === 'disconnected') forget(asker)
    return refuse(e.message)
  }
}

// Some tools send null for what they leave out, so every optional field takes null too.
// Who the connector says it is when a tool connects. The title and icons are what a tool shows
// beside it (MCP's Implementation: title, websiteUrl, icons), the painted w from public/. The
// first icon is inline, a 128px PNG under 10 KB (public/icon-128.png), for tools that only take
// an icon written into the answer itself; the whole answer must stay under 16,000 characters.
const SERVER_INFO = {
  name: 'whyspace',
  title: 'Whyspace',
  version: '1.0.0',
  websiteUrl: 'https://whyspace.app',
  icons: [
    { src: INLINE_ICON, mimeType: 'image/png', sizes: ['128x128'] },
    { src: `${CONNECTOR_URL}/favicon.svg`, mimeType: 'image/svg+xml', sizes: ['any'] },
    { src: `${CONNECTOR_URL}/icon-512.png`, mimeType: 'image/png', sizes: ['512x512'] },
    { src: `${CONNECTOR_URL}/icon-192.png`, mimeType: 'image/png', sizes: ['192x192'] }
  ]
}

export const mcp = createMcpHandler(
  (server) => {
    server.registerTool(
      'list_projects',
      {
        ...TOOLS.list_projects,
        inputSchema: z.object({}),
        annotations: { title: TOOLS.list_projects.title, readOnlyHint: true, openWorldHint: false }
      },
      (_args, ctx) =>
        run(ctx.http?.authInfo, async (token) => {
          const { member, workspaces, projects, archived, ...rest } = await call<Listed>(
            token,
            'connector_projects'
          )
          return {
            read_as: TEAMS_WORDS,
            member,
            workspaces,
            projects: projects?.map(inReadingOrder),
            archived,
            ...rest
          }
        })
    )

    server.registerTool(
      'create_project',
      {
        ...TOOLS.create_project,
        inputSchema: z.object({
          name: z
            .string(PROBLEMS.noProjectName)
            .trim()
            .min(1, PROBLEMS.noProjectName)
            .max(80, PROBLEMS.projectName)
            .describe(FIELDS.project.name),
          brief: z.string().max(280, PROBLEMS.brief).nullish().describe(FIELDS.project.brief),
          workspace_id: id.nullish().describe(FIELDS.project.workspace_id),
          icon: z.string().max(40, PROBLEMS.icon).nullish().describe(FIELDS.project.icon)
        }),
        annotations: {
          title: TOOLS.create_project.title,
          readOnlyHint: false,
          destructiveHint: false,
          // The same name sent again finds the project already there.
          idempotentHint: true,
          openWorldHint: false
        }
      },
      (args, ctx) =>
        run(ctx.http?.authInfo, async (token) => {
          const made = await call<{ saved: 'new' | 'exists' | 'archived'; project: Project }>(
            token,
            'connector_create_project',
            {
              p_name: args.name,
              p_brief: args.brief ?? null,
              p_workspace_id: args.workspace_id ?? null,
              p_icon: args.icon ?? null
            }
          )
          if (made.saved !== 'archived') await workedIn(token, made.project.id, { wrote: true })
          return {
            saved: made.saved,
            project: withProjectLink(made.project),
            next: createSteps(made.saved, made.project)
          }
        })
    )

    server.registerTool(
      'archive_project',
      {
        ...TOOLS.archive_project,
        inputSchema: z.object({
          project_id: id.describe(FIELDS.project.project_id),
          bring_back: z.boolean(PROBLEMS.bringBack).nullish().describe(FIELDS.project.bring_back)
        }),
        annotations: {
          title: TOOLS.archive_project.title,
          readOnlyHint: false,
          // Everything in an archived project is kept, and it can be brought back.
          destructiveHint: false,
          idempotentHint: true,
          openWorldHint: false
        }
      },
      (args, ctx) =>
        run(ctx.http?.authInfo, async (token) => {
          const bringBack = args.bring_back === true
          const done = await call<{
            did: 'archived' | 'brought_back' | 'unchanged'
            project: Project
          }>(token, 'connector_archive_project', {
            p_project_id: args.project_id,
            p_bring_back: bringBack
          })
          return {
            did: done.did,
            project: withProjectLink(done.project),
            next: archiveSteps(done.did, done.project, bringBack)
          }
        })
    )

    server.registerTool(
      'create_thread',
      {
        ...TOOLS.create_thread,
        inputSchema: z.object({
          project_id: id.describe(FIELDS.thread.project_id),
          name: z
            .string(PROBLEMS.noThreadName)
            .trim()
            .min(1, PROBLEMS.noThreadName)
            .max(60, PROBLEMS.threadName)
            .describe(FIELDS.thread.name),
          about: z.string().max(280, PROBLEMS.about).nullish().describe(FIELDS.thread.about),
          icon: z.string().max(40, PROBLEMS.icon).nullish().describe(FIELDS.thread.icon)
        }),
        annotations: {
          title: TOOLS.create_thread.title,
          readOnlyHint: false,
          destructiveHint: false,
          // The same name sent again finds the thread already there.
          idempotentHint: true,
          openWorldHint: false
        }
      },
      (args, ctx) =>
        run(ctx.http?.authInfo, async (token) => {
          const made = await call<{ saved: 'new' | 'exists' | 'archived'; thread: Thread }>(
            token,
            'connector_create_thread',
            {
              p_project_id: args.project_id,
              p_name: args.name,
              p_about: args.about ?? null,
              p_icon: args.icon ?? null
            }
          )
          await workedIn(token, made.thread.project_id)
          return {
            saved: made.saved,
            thread: withThreadLink(made.thread),
            next: threadSteps(made.saved, made.thread)
          }
        })
    )

    server.registerTool(
      'archive_thread',
      {
        ...TOOLS.archive_thread,
        inputSchema: z.object({
          thread_id: id.describe(FIELDS.thread.thread_id),
          restore: z.boolean(PROBLEMS.restore).nullish().describe(FIELDS.thread.restore)
        }),
        annotations: {
          title: TOOLS.archive_thread.title,
          readOnlyHint: false,
          // An archived thread keeps its page and everything in it, and it can be restored.
          destructiveHint: false,
          idempotentHint: true,
          openWorldHint: false
        }
      },
      (args, ctx) =>
        run(ctx.http?.authInfo, async (token) => {
          const restore = args.restore === true
          const done = await call<{ did: 'archived' | 'restored' | 'unchanged'; thread: Thread }>(
            token,
            'connector_archive_thread',
            { p_thread_id: args.thread_id, p_restore: restore }
          )
          await workedIn(token, done.thread.project_id)
          return {
            did: done.did,
            thread: withThreadLink(done.thread),
            next: threadArchiveSteps(done.did, done.thread, restore)
          }
        })
    )

    server.registerTool(
      'find_decisions',
      {
        ...TOOLS.find_decisions,
        inputSchema: z.object({
          query: z.string().max(500, PROBLEMS.query).nullish().describe(FIELDS.query),
          project_id: id.nullish().describe(FIELDS.project_id),
          thread_id: id.nullish().describe(FIELDS.thread_id),
          limit: z.number().int().min(1).max(25).nullish().describe(FIELDS.limit)
        }),
        annotations: { title: TOOLS.find_decisions.title, readOnlyHint: true, openWorldHint: false }
      },
      (args, ctx) =>
        run(ctx.http?.authInfo, async (token) => {
          const found = await call<{ decisions: Decision[] }>(token, 'connector_find_decisions', {
            p_query: args.query ?? null,
            p_project_id: args.project_id ?? null,
            p_thread_id: args.thread_id ?? null,
            p_limit: args.limit ?? 8
          })
          await workedIn(token, args.project_id, { thread: args.thread_id })
          return { read_as: TEAMS_WORDS, decisions: found.decisions.map(withLink) }
        })
    )

    server.registerTool(
      'get_decision',
      {
        ...TOOLS.get_decision,
        inputSchema: z.object({ decision_id: id.describe(FIELDS.decision_id) }),
        annotations: { title: TOOLS.get_decision.title, readOnlyHint: true, openWorldHint: false }
      },
      (args, ctx) =>
        run(ctx.http?.authInfo, async (token) => {
          const got = await call<Decision>(token, 'connector_decision', {
            p_decision_id: args.decision_id
          })
          await workedIn(token, got.project_id)
          return { read_as: TEAMS_WORDS, ...withLink(got) }
        })
    )

    server.registerTool(
      'log_decision',
      {
        ...TOOLS.log_decision,
        inputSchema: z.object({
          project_id: id.nullish().describe(FIELDS.log.project_id),
          title: z
            .string()
            .min(1, PROBLEMS.noTitle)
            .max(200, PROBLEMS.title)
            .describe(FIELDS.log.title),
          why: z.string().max(2000, PROBLEMS.why).nullish().describe(FIELDS.log.why),
          thread_id: id.nullish().describe(FIELDS.log.thread_id),
          quote: z.string().max(500, PROBLEMS.quote).nullish().describe(FIELDS.log.quote),
          chat_id: id.nullish().describe(FIELDS.log.chat_id),
          chat_title: z
            .string()
            .max(120, PROBLEMS.chatTitle)
            .nullish()
            .describe(FIELDS.log.chat_title),
          decision_id: id.nullish().describe(FIELDS.log.decision_id),
          builds_on: z.array(id).max(5, PROBLEMS.buildsOn).nullish().describe(FIELDS.log.builds_on),
          open: z.boolean(PROBLEMS.open).nullish().describe(FIELDS.log.open)
        }),
        annotations: {
          title: TOOLS.log_decision.title,
          readOnlyHint: false,
          destructiveHint: false,
          idempotentHint: true,
          openWorldHint: false
        }
      },
      (args, ctx) =>
        run(ctx.http?.authInfo, async (token) => {
          const startedAt = Date.now()
          if (!args.project_id && !args.decision_id)
            throw new Refusal('refused', PROBLEMS.noProject)
          // An open question is one the person asked to log before deciding it (Keller, Dec 3).
          // It has no why yet, and logging it again with the answer decides it.
          const open = args.open === true
          if (open && args.why?.trim()) throw new Refusal('refused', PROBLEMS.openWhy)
          const said = {
            p_project_id: args.project_id ?? null,
            p_title: args.title,
            p_thread_id: args.thread_id ?? null,
            p_quote: args.quote ?? null,
            p_chat_id: args.chat_id ?? null,
            p_chat_title: args.chat_title ?? null,
            p_decision_id: args.decision_id ?? null,
            p_builds_on: args.builds_on?.length ? args.builds_on : null
          }
          const logged = await call<{ saved: string; decision: Decision; chat_id: string }>(
            token,
            open ? 'connector_log_question' : 'connector_log_decision',
            open
              ? said
              : {
                  ...said,
                  p_why: args.why ?? null,
                  // Whyspace judges clashes now, so a tool no longer logs one itself.
                  p_clashes_with: null,
                  p_clash_note: null
                }
          )
          // Whyspace checks the decision while it's logged, and its answer goes back with what
          // to do about it. That part is the connector's job, never something the tool has to
          // remember to ask for. A question can't go against anything until it's decided.
          const [found] = await Promise.all([
            open ? null : checkClash(token, logged.decision.id, startedAt),
            workedIn(token, logged.decision.project_id, {
              thread: logged.decision.thread_id,
              doing: logged.decision.title,
              wrote: true
            })
          ])
          const checked = checkedFor(logged.decision.project_id, found)
          // It's the next version of an earlier decision now, so that's the one to hand back:
          // the decision logged is archived into it.
          const decision = checked.version
            ? { ...checked.version.of, version: checked.version.number }
            : withLink(logged.decision)
          return {
            saved: checked.version ? 'version' : logged.saved,
            decision,
            chat_id: logged.chat_id,
            ...checked,
            next: nextSteps({ saved: logged.saved, open, ...checked })
          }
        })
    )

    server.registerTool(
      'answer_clash',
      {
        ...TOOLS.answer_clash,
        inputSchema: z.object({
          decision_id: id.describe(FIELDS.answer.decision_id),
          answer: z
            .enum(
              [
                'use_theirs',
                'use_mine',
                'ask_why',
                'not_a_clash',
                'update_it',
                'keep_both',
                'add_it'
              ],
              PROBLEMS.answer
            )
            .describe(FIELDS.answer.answer),
          reason: z.string().max(500, PROBLEMS.reason).nullish().describe(FIELDS.answer.reason),
          new_title: z
            .string()
            .max(200, PROBLEMS.title)
            .nullish()
            .describe(FIELDS.answer.new_title),
          new_why: z.string().max(2000, PROBLEMS.why).nullish().describe(FIELDS.answer.new_why)
        }),
        annotations: {
          title: TOOLS.answer_clash.title,
          readOnlyHint: false,
          // A dropped decision can be brought back in Whyspace, so nothing is lost.
          destructiveHint: false,
          idempotentHint: true,
          openWorldHint: false
        }
      },
      (args, ctx) =>
        run(ctx.http?.authInfo, async (token) => {
          const startedAt = Date.now()
          const theirs = args.answer === 'use_theirs'
          const answered = await call<{
            did: Answered
            decision: Decision
            with: Decision
            same_person: boolean
            chat_id?: string
          }>(token, 'connector_answer_clash', {
            p_decision_id: args.decision_id,
            p_answer: args.answer,
            p_reason: args.answer === 'use_mine' ? (args.reason ?? null) : null,
            p_title: theirs ? (args.new_title ?? null) : null,
            p_why: theirs ? (args.new_why ?? null) : null
          })
          // A reworded decision is a new one to check: it may go against something else.
          const [found] = await Promise.all([
            answered.did === 'changed' ? checkClash(token, answered.decision.id, startedAt) : null,
            workedIn(token, answered.decision.project_id, {
              thread: answered.decision.thread_id,
              doing: answered.decision.title,
              wrote: true
            })
          ])
          const checked = checkedFor(answered.decision.project_id, found)
          const teammate = answered.same_person ? undefined : answered.with.decided_by
          return {
            did: answered.did,
            decision: withLink(answered.decision),
            with: withLink(answered.with),
            ...(answered.chat_id && { chat_url: `${APP_URL}/#/chats/${answered.chat_id}` }),
            ...checked,
            next: answerSteps({
              did: answered.did,
              teammate: typeof teammate === 'string' ? teammate.split(' ')[0] : undefined,
              ...checked
            })
          }
        })
    )

    server.registerTool(
      'find_tasks',
      {
        ...TOOLS.find_tasks,
        inputSchema: z.object({
          query: z.string().max(500, PROBLEMS.query).nullish().describe(FIELDS.task.query),
          project_id: id.nullish().describe(FIELDS.task.project_id),
          thread_id: id.nullish().describe(FIELDS.task.thread_id),
          assignee: person.nullish().describe(FIELDS.task.assignee),
          status: z
            .enum(['open', 'to_do', 'in_progress', 'done', 'all'], PROBLEMS.findStatus)
            .nullish()
            .describe(FIELDS.task.status),
          due_by: day.nullish().describe(FIELDS.task.due_by),
          limit: z
            .number(PROBLEMS.taskLimit)
            .int(PROBLEMS.taskLimit)
            .min(1, PROBLEMS.taskLimit)
            .max(50, PROBLEMS.taskLimit)
            .nullish()
            .describe(FIELDS.task.limit)
        }),
        annotations: { title: TOOLS.find_tasks.title, readOnlyHint: true, openWorldHint: false }
      },
      (args, ctx) =>
        run(ctx.http?.authInfo, async (token) => {
          const found = await call<{ tasks: Task[] }>(token, 'connector_find_tasks', {
            p_query: args.query ?? null,
            p_project_id: args.project_id ?? null,
            p_thread_id: args.thread_id ?? null,
            p_assignee: args.assignee ?? null,
            p_status: args.status ?? null,
            p_due_by: args.due_by ?? null,
            p_limit: args.limit ?? 15
          })
          await workedIn(token, args.project_id, { thread: args.thread_id })
          return { read_as: TEAMS_WORDS, tasks: found.tasks.map(withTaskLink) }
        })
    )

    server.registerTool(
      'get_task',
      {
        ...TOOLS.get_task,
        inputSchema: z.object({ task_id: id.describe(FIELDS.task.task_id) }),
        annotations: { title: TOOLS.get_task.title, readOnlyHint: true, openWorldHint: false }
      },
      (args, ctx) =>
        run(ctx.http?.authInfo, async (token) => {
          const got = await call<Task>(token, 'connector_task', { p_task_id: args.task_id })
          await workedIn(token, got.project_id)
          return { read_as: TEAMS_WORDS, ...withTaskLink(got) }
        })
    )

    server.registerTool(
      'create_task',
      {
        ...TOOLS.create_task,
        inputSchema: z.object({
          project_id: id.describe(FIELDS.task.new_project_id),
          title: z
            .string(PROBLEMS.noTaskTitle)
            .trim()
            .min(1, PROBLEMS.noTaskTitle)
            .max(200, PROBLEMS.taskTitle)
            .describe(FIELDS.task.title),
          thread_id: id.nullish().describe(FIELDS.task.new_thread_id),
          description: z
            .string()
            .max(1000, PROBLEMS.taskDescription)
            .nullish()
            .describe(FIELDS.task.description),
          assignees: people.nullish().describe(FIELDS.task.assignees),
          due_on: day.nullish().describe(FIELDS.task.due_on),
          decision_id: id.nullish().describe(FIELDS.task.decision_id)
        }),
        annotations: { title: TOOLS.create_task.title, ...TASK_ADDS }
      },
      (args, ctx) =>
        run(ctx.http?.authInfo, async (token) => {
          const made = await call<{ saved: 'new' | 'exists'; task: Task }>(
            token,
            'connector_create_task',
            {
              p_project_id: args.project_id,
              p_title: args.title,
              p_thread_id: args.thread_id ?? null,
              p_description: args.description ?? null,
              // Left out, it's on the person; an empty list leaves it on nobody.
              p_assignees: args.assignees ?? null,
              p_due_on: args.due_on ?? null,
              p_decision_id: args.decision_id ?? null
            }
          )
          await workedIn(token, made.task.project_id, {
            thread: made.task.thread_id,
            doing: made.task.title,
            wrote: true
          })
          return {
            saved: made.saved,
            task: withTaskLink(made.task),
            next: taskSteps(made.saved, made.task)
          }
        })
    )

    server.registerTool(
      'update_task',
      {
        ...TOOLS.update_task,
        inputSchema: z.object({
          task_id: id.describe(FIELDS.task.task_id),
          status: z
            .enum(['to_do', 'in_progress', 'done'], PROBLEMS.taskStatus)
            .nullish()
            .describe(FIELDS.task.new_status),
          assign: people.nullish().describe(FIELDS.task.assign),
          unassign: people.nullish().describe(FIELDS.task.unassign),
          title: z
            .string(PROBLEMS.noTaskTitle)
            .trim()
            .min(1, PROBLEMS.noTaskTitle)
            .max(200, PROBLEMS.taskTitle)
            .nullish()
            .describe(FIELDS.task.title),
          description: z
            .string()
            .max(1000, PROBLEMS.taskDescription)
            .nullish()
            .describe(FIELDS.task.description),
          due_on: z
            .string(PROBLEMS.dueOn)
            .trim()
            .refine((v) => v === '' || v.toLowerCase() === 'none' || isDay(v), PROBLEMS.dueOn)
            .nullish()
            .describe(FIELDS.task.new_due_on),
          thread_id: id.nullish().describe(FIELDS.task.move_thread_id),
          comment: z.string().max(2000, PROBLEMS.comment).nullish().describe(FIELDS.task.comment)
        }),
        annotations: { title: TOOLS.update_task.title, ...TASK_CHANGES }
      },
      (args, ctx) =>
        run(ctx.http?.authInfo, async (token) => {
          const done = await call<{
            did: 'updated' | 'unchanged'
            changed: string[]
            task: Task
          }>(token, 'connector_update_task', {
            p_task_id: args.task_id,
            p_title: args.title ?? null,
            p_description: args.description ?? null,
            p_status: args.status ?? null,
            p_due_on: args.due_on ?? null,
            p_assign: args.assign?.length ? args.assign : null,
            p_unassign: args.unassign?.length ? args.unassign : null,
            p_thread_id: args.thread_id ?? null,
            p_comment: args.comment?.trim() || null
          })
          await workedIn(token, done.task.project_id, {
            thread: done.task.thread_id,
            doing: done.task.title,
            wrote: true
          })
          return {
            did: done.did,
            changed: done.changed,
            task: withTaskLink(done.task),
            next: taskUpdateSteps(done.did, done.changed, done.task)
          }
        })
    )

    server.registerTool(
      'find_artifacts',
      {
        ...TOOLS.find_artifacts,
        inputSchema: z.object({
          query: z.string().max(500, PROBLEMS.query).nullish().describe(FIELDS.artifact.query),
          project_id: id.nullish().describe(FIELDS.project_id),
          thread_id: id.nullish().describe(FIELDS.thread_id),
          limit: z.number().int().min(1).max(25).nullish().describe(FIELDS.artifact.limit)
        }),
        annotations: { title: TOOLS.find_artifacts.title, readOnlyHint: true, openWorldHint: false }
      },
      (args, ctx) =>
        run(ctx.http?.authInfo, async (token) => {
          const found = await call<{ artifacts: Artifact[] }>(token, 'connector_find_artifacts', {
            p_query: args.query ?? null,
            p_project_id: args.project_id ?? null,
            p_thread_id: args.thread_id ?? null,
            p_limit: args.limit ?? 10
          })
          await workedIn(token, args.project_id)
          return {
            read_as: TEAMS_WORDS,
            artifacts: found.artifacts.map(withDocLink),
            next: ["Call get_artifact for a doc's newest text before you read, quote or change it."]
          }
        })
    )

    server.registerTool(
      'get_artifact',
      {
        ...TOOLS.get_artifact,
        inputSchema: z.object({
          artifact_id: id.describe(FIELDS.artifact.artifact_id),
          version: z
            .number(PROBLEMS.version)
            .int(PROBLEMS.version)
            .min(1, PROBLEMS.version)
            .nullish()
            .describe(FIELDS.artifact.version)
        }),
        annotations: { title: TOOLS.get_artifact.title, readOnlyHint: true, openWorldHint: false }
      },
      (args, ctx) =>
        run(ctx.http?.authInfo, async (token) => {
          const got = await call<Artifact>(token, 'connector_artifact', {
            p_artifact_id: args.artifact_id,
            p_version: args.version ?? null
          })
          await workedIn(token, got.project_id)
          return { read_as: TEAMS_WORDS, ...withDocLink(got), next: docSteps('got', got) }
        })
    )

    server.registerTool(
      'save_artifact',
      {
        ...TOOLS.save_artifact,
        inputSchema: z.object({
          project_id: id.describe(FIELDS.artifact.project_id),
          name: z
            .string(PROBLEMS.noName)
            .min(1, PROBLEMS.noName)
            .max(120, PROBLEMS.name)
            .describe(FIELDS.artifact.name),
          text: z.string().max(200_000, PROBLEMS.text).nullish().describe(FIELDS.artifact.text),
          link: z
            .string()
            .max(2000, PROBLEMS.link)
            .regex(/^\s*https:\/\/\S+\s*$/i, PROBLEMS.link)
            .nullish()
            .describe(FIELDS.artifact.link),
          thread_id: id.nullish().describe(FIELDS.artifact.thread_id),
          summary: z
            .string()
            .max(200, PROBLEMS.summary)
            .nullish()
            .describe(FIELDS.artifact.summary),
          note: z.string().max(200, PROBLEMS.note).nullish().describe(FIELDS.artifact.note),
          chat_id: id.nullish().describe(FIELDS.artifact.chat_id),
          pictures
        }),
        annotations: { title: TOOLS.save_artifact.title, ...DOC_CHANGES }
      },
      (args, ctx) =>
        run(ctx.http?.authInfo, async (token) => {
          let text = args.text || null
          const link = args.link?.trim() || null
          if (!text === !link) throw new Refusal('refused', PROBLEMS.textOrLink)
          if (link && isChatLink(link)) throw new Refusal('refused', PROBLEMS.chatLink)
          if (link && args.pictures?.length) throw new Refusal('refused', PROBLEMS.textOrLink)
          // Its pictures go in first, so the text points at the copies Whyspace keeps.
          let pictured: Pictured | null = null
          if (text && needsStoring(text, args.pictures)) {
            pictured = await storePictures(token, args.project_id, text, args.pictures)
            text = pictured.text
          }
          const saved = await call<{ saved: 'new' | 'exists'; artifact: Artifact }>(
            token,
            'connector_save_artifact',
            {
              p_project_id: args.project_id,
              p_name: args.name,
              p_text: text,
              p_link: link,
              p_thread_id: args.thread_id ?? null,
              p_summary: args.summary ?? null,
              p_note: args.note ?? null,
              p_chat_id: args.chat_id ?? null
            }
          )
          await workedIn(token, saved.artifact.project_id, {
            artifact: saved.artifact.id,
            doing: saved.artifact.name,
            wrote: true
          })
          return {
            saved: saved.saved,
            artifact: withDocLink(saved.artifact),
            ...(pictured && { pictures: pictured.stored }),
            next: [
              ...docSteps(saved.saved, saved.artifact),
              ...(saved.saved === 'new' ? pictureSteps(pictured?.left_out ?? []) : [])
            ]
          }
        })
    )

    server.registerTool(
      'update_artifact',
      {
        ...TOOLS.update_artifact,
        inputSchema: z.object({
          artifact_id: id.describe(FIELDS.artifact.artifact_id),
          text: z
            .string(PROBLEMS.noText)
            .min(1, PROBLEMS.noText)
            .max(200_000, PROBLEMS.text)
            .describe(FIELDS.artifact.new_text),
          based_on: z
            .number(PROBLEMS.basedOn)
            .int(PROBLEMS.basedOn)
            .min(1, PROBLEMS.basedOn)
            .describe(FIELDS.artifact.based_on),
          note: z.string().max(200, PROBLEMS.note).nullish().describe(FIELDS.artifact.note),
          chat_id: id.nullish().describe(FIELDS.artifact.chat_id),
          pictures
        }),
        annotations: { title: TOOLS.update_artifact.title, ...DOC_CHANGES }
      },
      (args, ctx) =>
        run(ctx.http?.authInfo, async (token) => {
          // Its pictures go in first, in the doc's own project, so the text points at the copies Whyspace keeps.
          let text = args.text
          let pictured: Pictured | null = null
          if (needsStoring(text, args.pictures)) {
            const doc = await call<Artifact>(token, 'connector_artifact', {
              p_artifact_id: args.artifact_id,
              p_version: null
            })
            pictured = await storePictures(token, doc.project_id, text, args.pictures)
            text = pictured.text
          }
          const saved = await call<{
            saved: 'updated' | 'stale' | 'unchanged'
            artifact: Artifact
          }>(token, 'connector_update_artifact', {
            p_artifact_id: args.artifact_id,
            p_text: text,
            p_based_on: args.based_on,
            p_note: args.note ?? null,
            p_chat_id: args.chat_id ?? null
          })
          await workedIn(token, saved.artifact.project_id, {
            artifact: saved.artifact.id,
            doing: saved.artifact.name,
            wrote: true
          })
          // Whyspace's copy wins: a stale update comes back with the newest text to start again from.
          return {
            saved: saved.saved,
            artifact: withDocLink(saved.artifact),
            ...(pictured && { pictures: pictured.stored }),
            next: [
              ...docSteps(saved.saved, saved.artifact),
              ...(saved.saved === 'updated' ? pictureSteps(pictured?.left_out ?? []) : [])
            ]
          }
        })
    )

    // What the tool is working on, for Who's on what (Keller, Dec 7). Its reads and saves keep it
    // showing (workedIn); this says what it is before anything is saved, and ends it when done.
    server.registerTool(
      'working_on',
      {
        ...TOOLS.working_on,
        inputSchema: z.object({
          project_id: id.describe(FIELDS.working.project_id),
          what: z.string().max(120, PROBLEMS.what).nullish().describe(FIELDS.working.what),
          thread_id: id.nullish().describe(FIELDS.working.thread_id),
          artifact_id: id.nullish().describe(FIELDS.working.artifact_id),
          done: z.boolean(PROBLEMS.done).nullish().describe(FIELDS.working.done)
        }),
        annotations: {
          title: TOOLS.working_on.title,
          readOnlyHint: false,
          destructiveHint: false,
          // Saying the same thing again only keeps it showing.
          idempotentHint: true,
          openWorldHint: false
        }
      },
      (args, ctx) =>
        run(ctx.http?.authInfo, async (token) => {
          const done = args.done === true
          const what = args.what?.trim() ?? ''
          if (!done && !what) throw new Refusal('refused', PROBLEMS.noWhat)
          const on = await call<WorkingOn>(token, 'connector_working_on', {
            p_project_id: args.project_id,
            p_what: done ? null : what,
            p_thread_id: args.thread_id ?? null,
            p_artifact_id: args.artifact_id ?? null,
            p_done: done
          })
          return {
            ...on,
            url: on.thread_id
              ? `${APP_URL}/#/p/${on.project_id}/t/${on.thread_id}`
              : `${APP_URL}/#/p/${on.project_id}/home`,
            next: workingSteps(on)
          }
        })
    )
  },
  {
    serverInfo: SERVER_INFO,
    instructions: INSTRUCTIONS,
    // The tools never change, so there is nothing to listen for. Saying so stops a tool on
    // MCP's 2026-07-28 revision, like Claude, from holding a listening stream open, which Vercel
    // cuts after 30 seconds, each time, for as long as the tool stays connected.
    capabilities: { tools: { listChanged: false } },
    // No tracing: what a member's tool reads and logs stays between them and Whyspace.
    telemetry: false
  }
)
