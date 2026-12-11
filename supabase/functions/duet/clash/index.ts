// The clash check, as a job of the duet function: POST { job: 'clash', decision_id }.
//
// Whyspace is the one judge of clashes. The app asks after a decision is made, confirmed or
// changed in Whyspace. The connector asks right after an AI tool logs one, with the tool's own
// token, so the tool can tell its person in the same breath. Either way the check runs as
// whoever asked: the database's access rules decide what it reads.
//
//   -> { check: 'clear' }    it goes against nothing
//   -> { check: 'clash', fresh, clash: { id, why, held, answer?, with, same_person } }
//   -> { check: 'off' }      the workspace's owner switched AI off
//   -> { check: 'failed' }   it couldn't finish: nothing is recorded, and the next save tries again
//
// POST { job: 'clash', dry: true, workspace_id, decision, standing } runs the same two reads on
// what the caller sends and saves nothing but what it cost. The test pairs on the testing page
// (#/test) run this way.
//
// The steps are in check.ts, the two reads in judge.ts and their prompts in prompt.ts. Jev's first
// read, which can stand in for Haiku's, is in jev.ts.
//
// Until RECHECK_UNTIL, a check Jev settles alone is read again after the answer is sent, the way it
// was read before Jev (check.ts, recheck), and only logged: its reads under the job clash-recheck,
// then one row with what it found (model 'recheck', prompt_version 'clear', 'clash:<id>',
// 'update:<id>' or 'failed', no cost), all under the check's own run_id. To see how often Jev's
// clear missed something:
//   select split_part(prompt_version, ':', 1) as found, count(*) from ai_usage
//   where job = 'clash-recheck' and model = 'recheck' group by 1

import type { SupabaseClient } from 'npm:@supabase/supabase-js@2.119.0'
import { AiOff, claude, memberLedger, roomFrom, type Ledger } from '../../_shared/claude.ts'
import { isUuid, refusal, reply } from '../../_shared/http.ts'
import { jev } from '../../_shared/jev.ts'
import type { Call, Job } from '../job.ts'
import {
  check,
  CHECK_MS,
  dryOf,
  dryRun,
  foundOf,
  type Parts,
  type Rpc,
  type TimedAsk
} from './check.ts'
import { JEV_CLASH_VERSION, jevFirst } from './jev.ts'
import { meaningOf } from './meaning.ts'
import { writeQuestion, type QuestionRead } from './question.ts'

const JOB = 'clash'
const RECHECK_JOB = 'clash-recheck'
// Two weeks after Jev goes live (Keller, Dec 11): set to the day it deploys, plus 14 days.
const RECHECK_UNTIL = Date.parse('2026-12-31T00:00:00Z')

declare const EdgeRuntime: { waitUntil(work: Promise<unknown>): void } | undefined

// An AI tool's token only reaches the database's connector_* functions, so each of the check's
// functions has a twin there that first makes sure the member still allows the tool.
const rpcOf =
  (db: SupabaseClient, tool: boolean): Rpc =>
  async <T>(fn: string, args: Record<string, unknown>) => {
    const { data, error } = await db.rpc(tool ? `connector_${fn}` : fn, args)
    return {
      data: (data ?? null) as T | null,
      error: error ? { code: error.code, message: error.message } : null
    }
  }

// What a tool's check cost, logged to its member's workspace.
const toolLedger = (db: SupabaseClient, workspaceId: string): Ledger => ({
  // The check read the owner's switch before it got here (clash_read), and stopped if it's off.
  aiOn: () => Promise.resolve(true),
  // The workspace's AI credits, read through the connector's own door.
  room: () => roomFrom(db, 'connector_ai_room', workspaceId),
  log: async (row) => {
    const { data, error } = await db.rpc('connector_log_ai_usage', {
      p_workspace_id: workspaceId,
      p_job: row.job,
      p_model: row.model,
      p_prompt_version: row.promptVersion,
      p_input_tokens: row.input,
      p_cache_write_tokens: row.cacheWrite,
      p_cache_read_tokens: row.cacheRead,
      p_output_tokens: row.output,
      p_requests: row.requests,
      p_cost_usd: row.costUsd,
      p_outcome: row.outcome,
      p_run_id: row.run
    })
    if (error) console.error("clash: a tool's check could not be logged", error)
    return error ? null : ((data as string | null) ?? null)
  }
})

// Claude for one of the check's reads, under `job`, logged with the check's run.
const askerOf =
  (job: string, ledger: Ledger, run: string): TimedAsk =>
  async (q, ms) => {
    const answer = await claude(
      {
        job,
        promptVersion: q.promptVersion,
        model: q.model,
        system: q.system,
        prompt: q.prompt,
        schema: q.schema,
        effort: q.effort,
        maxTokens: q.maxTokens,
        run,
        deadlineMs: ms
      },
      ledger
    )
    return { data: answer.data, stop: answer.stop }
  }

function partsOf(call: Call): Parts {
  const tool = !!call.clientId
  // The request's time starts here, and every read in it shares it.
  const endsAt = Date.now() + CHECK_MS
  const ledgerOf = (workspaceId: string): Ledger =>
    tool ? toolLedger(call.db, workspaceId) : memberLedger(call.db, workspaceId)
  return {
    rpc: rpcOf(call.db, tool),
    tool,
    timeLeft: () => endsAt - Date.now(),
    // Jev reads first (jev.ts). Without its key it answers nothing, and Haiku reads as before.
    first: ({ workspaceId, run }) => {
      const ledger = ledgerOf(workspaceId)
      return jevFirst((state, questions) =>
        jev({ job: JOB, promptVersion: JEV_CLASH_VERSION, state, questions, run }, ledger)
      )
    },
    asker: ({ workspaceId, run }) => askerOf(JOB, ledgerOf(workspaceId), run),
    recheck: ({ workspaceId, run }) => {
      if (Date.now() >= RECHECK_UNTIL) return null
      const ledger = ledgerOf(workspaceId)
      return {
        ask: askerOf(RECHECK_JOB, ledger, run),
        found: async (v) => {
          await ledger.log({
            job: RECHECK_JOB,
            model: 'recheck',
            promptVersion: foundOf(v),
            input: 0,
            cacheWrite: 0,
            cacheRead: 0,
            output: 0,
            requests: 0,
            costUsd: 0,
            outcome: 'end',
            run
          })
        }
      }
    },
    isOff: (e) => e instanceof AiOff,
    meaningOf,
    later: (work) => {
      const done = work().catch((e) => console.error('clash: work after the answer failed', e))
      if (typeof EdgeRuntime !== 'undefined') EdgeRuntime.waitUntil(done)
    },
    newId: () => crypto.randomUUID()
  }
}

export const clash: Job = {
  // The connector asks for an AI tool, with the tool's token. The database's connector_clash_*
  // functions make sure the member still allows the tool.
  tools: true,
  async run(call: Call): Promise<Response> {
    const parts = partsOf(call)

    if (call.body.dry === true) {
      if (parts.tool) return reply(403, { error: 'An AI tool only checks a decision it logged.' })
      const dry = dryOf(call.body, isUuid)
      if (!dry) return reply(400, { error: 'Send a decision and the confirmed ones to read.' })
      // Only someone in the workspace tests on its AI. The access rules answer that.
      const mine = await call.db
        .from('workspaces')
        .select('id')
        .eq('id', dry.workspaceId)
        .maybeSingle()
      if (!mine.data) return reply(403, { error: 'Only people in a workspace use its AI.' })
      return reply(200, await dryRun(dry, parts))
    }

    // A clash found before clashes had a question gets one, once (question.ts). Only the app asks.
    if (call.body.question_for !== undefined) {
      if (parts.tool) return reply(403, { error: 'An AI tool only checks a decision it logged.' })
      if (!isUuid(call.body.question_for)) return reply(400, { error: 'Send the clash.' })
      const clashId = call.body.question_for
      const written = await writeQuestion(clashId, {
        read: async (id) => {
          const { data, error } = await call.db.rpc('clash_question_read', { p_clash_id: id })
          return { data: (data ?? null) as QuestionRead | null, error }
        },
        save: async (id, question) => {
          const { error } = await call.db.rpc('clash_question_saved', {
            p_clash_id: id,
            p_question: question
          })
          return { error }
        },
        asker: (workspaceId) => (q) =>
          parts.asker({ workspaceId, run: crypto.randomUUID() })(q, 20_000),
        isOff: parts.isOff
      })
      return reply(200, written)
    }

    if (!isUuid(call.body.decision_id)) return reply(400, { error: 'Send the decision to check.' })
    const result = await check(call.body.decision_id, parts)
    if (result.check === 'refused') return refusal(result.error, 'duet/clash')
    return reply(200, result)
  }
}
