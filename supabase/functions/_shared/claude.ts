// The only place Whyspace calls Claude.
//
// Every AI job goes through claude(). It picks the model for the job, puts the house rules first,
// orders the request so the part that repeats is read from Claude's cache, streams, lets Claude use
// the job's tools, and logs the tokens and the cost.
//
// The key is the Edge Function secret ANTHROPIC_API_KEY. It is read here and nowhere else, and it
// never leaves this server: not to the app, not to a log, not into an error.
//
// A job that answers a person gives Claude its `record` and gets `citations` back: Claude can only
// point at what it was given, so a chip in the app can only open something real. A job that works
// in the background gives a `schema` and gets `data` back in that shape. One request can't do
// both, which is why a job is one or the other.

import Anthropic from 'npm:@anthropic-ai/sdk@1.12.0'
import type { SupabaseClient } from 'npm:@supabase/supabase-js@2.119.0'
import { HOUSE_RULES, HOUSE_VERSION } from './house-rules.ts'

// The models -------------------------------------------------------------------------

// The only place a model is named. The writer writes what people read. The reader does the
// background reading.
export const MODELS = { writer: 'claude-sonnet-5-5', reader: 'claude-haiku-5-5' } as const
export type Role = keyof typeof MODELS

// US dollars for a million tokens, from Claude's price list. `cacheWrite` is a 5-minute write and
// `cacheWrite1h` a 1-hour one. The reader costs more once a prompt passes 100,000 tokens.
type Price = {
  input: number
  output: number
  cacheRead: number
  cacheWrite: number
  cacheWrite1h: number
}
const priced = (input: number, output: number, cacheRead: number): Price => ({
  input,
  output,
  cacheRead,
  cacheWrite: input * 1.25,
  cacheWrite1h: input * 2
})
const PRICES: { model: string; price: (promptTokens: number) => Price }[] = [
  { model: 'claude-sonnet-5-5', price: () => priced(2, 10, 0.1) },
  // The model a request falls back to when the writer's safety filters decline it.
  { model: 'claude-sonnet-5', price: () => priced(2, 10, 0.2) },
  {
    model: 'claude-haiku-5-5',
    price: (prompt) => (prompt > 100_000 ? priced(0.5, 2.5, 0.05) : priced(0.1, 0.5, 0.01))
  }
]
// The longest name that fits, so a dated id still finds its price. A model that isn't listed is
// charged as the writer, the dearest of ours, so the log never undercounts.
function priceOf(model: string, promptTokens: number): Price {
  const found = PRICES.filter((p) => model.startsWith(p.model)).sort(
    (a, b) => b.model.length - a.model.length
  )[0]
  if (!found) console.error(`claude: no price for ${model}, charged as the writer.`)
  return (found ?? PRICES[0]).price(promptTokens)
}

// What a job sends and gets back ----------------------------------------------------------

/** One thing Claude may read: a decision, a doc. A citation of it comes back with its `source`. */
export interface Entry {
  /** What it is and which one, like `decision:<id>`. Unique in a request. */
  source: string
  title: string
  /** Its text, in parts. A citation points at the parts it used. */
  text: string[]
}

/** One turn of the chat so far, as plain text. */
export interface Turn {
  role: 'user' | 'assistant'
  text: string
}

/** What a tool gives back: more to read (which Claude can cite), plain text, or why it couldn't. */
export type ToolAnswer = { entries: Entry[] } | { text: string } | { error: string }

/** Something Claude can do while it answers. It runs here, as the person asking. */
export interface Tool {
  name: string
  description: string
  /** The JSON Schema of what it takes. */
  input: Record<string, unknown>
  run(input: Record<string, unknown>): Promise<ToolAnswer>
}

export type Effort = 'low' | 'medium' | 'high' | 'xhigh' | 'max'

export interface ClaudeRequest {
  /** Which AI job this is, like `ask`. It names the row in the usage log. */
  job: string
  /** The job's prompt version, like `ask-1`. The house rules' version is added in front. */
  promptVersion: string
  /** `writer` for what people read, `reader` for background reading. */
  model: Role
  /** The job's own prompt. The house rules go in front of it. */
  system: string
  /** One question. Or `messages`, for a chat: the turns so far, ending on the person's. */
  prompt?: string
  messages?: Turn[]
  /** What Claude may read and cite. It is sent first and read from the cache when it repeats. */
  record?: Entry[]
  /** A JSON Schema: Claude answers in that shape, as `data`. Not with `tools`, and no citations. */
  schema?: Record<string, unknown>
  tools?: Tool[]
  /** Where an answer stops, Claude's thinking included. 1,500 unless the job says otherwise. */
  maxTokens?: number
  /** How hard Claude thinks. The writer starts at low, which suits a chat; the reader at its own default. */
  effort?: Effort
  /** Groups the calls of one piece of work in the usage log. */
  run?: string
  /**
   * How long this call may take, in milliseconds, tools and retries included. 65 seconds unless the
   * job gives it less: a job that calls more than once shares the time one request can count on.
   */
  deadlineMs?: number
  /** Each piece of the answer as it arrives. */
  onText?(delta: string): void
  /** Claude is about to use a tool. What it wrote before that isn't part of the answer. */
  onTool?(name: string, input: Record<string, unknown>): void
}

export interface Citation {
  source: string
  title: string
  /** The first words Claude quoted from it. */
  quote: string
}

export type Outcome = 'end' | 'cut' | 'refused' | 'failed'

export interface Usage {
  /** The model that answered. */
  model: string
  input: number
  cacheWrite: number
  cacheRead: number
  output: number
  requests: number
  costUsd: number
}

export interface ClaudeAnswer<T = unknown> {
  /** What Claude wrote. Empty when it declined. */
  text: string
  /** With a `schema`: the answer in that shape, or null when it didn't come whole. */
  data: T | null
  /** What the answer cites, each source once, in the order it was first used. */
  citations: Citation[]
  usage: Usage
  /** The row in the usage log, or null when it couldn't be logged. */
  usageId: string | null
  /** end: Claude finished. cut: it ran out of room. refused: it declined. */
  stop: Exclude<Outcome, 'failed'>
}

// The usage log ---------------------------------------------------------------------

export interface UsageRow extends Usage {
  job: string
  /** The house rules' version and the job's, like `house-1+ask-1`. */
  promptVersion: string
  outcome: Outcome
  run: string | null
}

/**
 * How much of this month's AI credits the workspace has left (the migration ai_credits). fine: under
 * 90% used. low: 90% or more. out: all of it, so answers pause. stopped: 25% over, so the record
 * keeping pauses too. busy: nothing to do with the month's credits. Free workspaces have used the
 * day's credits between them, or this person has made too many calls this hour (the migration
 * free_ai_credits_per_owner), so the call waits like one Claude couldn't take.
 */
export type Room = 'fine' | 'low' | 'out' | 'stopped' | 'busy'

/**
 * Where a call checks the workspace's AI switch and its credits, and logs what it used. `log`
 * answers the row's id, or null when it couldn't log, and never throws: the answer is kept either way.
 */
export interface Ledger {
  aiOn(): Promise<boolean>
  room(): Promise<Room>
  log(row: UsageRow): Promise<string | null>
}

/**
 * Reads the room left from one of the database's functions. When the database doesn't answer, the
 * call doesn't go ahead: nothing is spent that couldn't be counted.
 */
export async function roomFrom(
  db: SupabaseClient,
  fn: 'ai_room' | 'connector_ai_room',
  workspaceId: string
): Promise<Room> {
  const { data, error } = await db.rpc(fn, { p_workspace_id: workspaceId })
  if (error) {
    console.error('claude: the AI credits could not be read', error)
    throw new ClaudeFailed('The AI credits could not be read.')
  }
  return data === 'low' || data === 'out' || data === 'stopped' || data === 'busy' ? data : 'fine'
}

/** The ledger for a person signed in to Whyspace: `db` carries their own token. */
export function memberLedger(db: SupabaseClient, workspaceId: string): Ledger {
  return {
    async aiOn() {
      const { data, error } = await db
        .from('workspaces')
        .select('ai_on')
        .eq('id', workspaceId)
        .maybeSingle()
      if (error) throw error
      return data?.ai_on === true
    },
    room: () => roomFrom(db, 'ai_room', workspaceId),
    async log(row) {
      try {
        const { data, error } = await db.rpc('log_ai_usage', {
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
        if (error) throw error
        return typeof data === 'string' ? data : null
      } catch (e) {
        console.error('claude: the usage of a call could not be logged', e)
        return null
      }
    }
  }
}

// When a call can't go ahead ----------------------------------------------------------------

/** What a person is told when the owner has turned AI off. */
export const AI_OFF = 'AI is off for this workspace.'

/** The owner turned AI off for the workspace. Thrown before anything is spent. */
export class AiOff extends Error {
  constructor() {
    super(AI_OFF)
    this.name = 'AiOff'
  }
}

/** What a person is told when the workspace has used this month's AI credits. */
export const NO_CREDITS = 'Your team is out of AI credits for this month.'

/**
 * The workspace used this month's AI credits. Thrown before anything is spent. It is a kind of AI
 * off, so every job that stops quietly when AI is off stops the same way here.
 */
export class NoCredits extends AiOff {
  constructor() {
    super()
    this.message = NO_CREDITS
    this.name = 'NoCredits'
  }
}

// The jobs that keep the team's record whole: they go on past the month's credits, up to 25% over.
// Every other job answers someone, and pauses once the credits are used.
const RECORD_JOBS = new Set(['clash', 'log', 'context', 'meetings', 'docs'])

/** The request to Claude didn't go through, after the SDK's own retries. */
export class ClaudeFailed extends Error {
  /** Claude's status, when it answered at all. 429 and 529 mean it's busy. */
  status?: number
  constructor(message: string, status?: number) {
    super(message)
    this.name = 'ClaudeFailed'
    this.status = status
  }
}

// The call --------------------------------------------------------------------------

const MAX_TOKENS = 1500
// How many times Claude may use tools in one answer. Past it, a tool says so and Claude answers
// from what it has.
const TOOL_ROUNDS = 4
// One call may take this long, tools and retries included. Supabase stops the worker that runs a
// function 150 seconds after it started (on the free plan), and gives it new requests for the
// first half of that. So 75 seconds is what a request can count on: a call ends before then, with
// time left to log it and to save what it wrote. A job that calls more than once gives each call
// its share with `deadlineMs`.
const DEADLINE_MS = 65_000
// How long Claude may take to start answering one request. The SDK tries once more after that,
// and both tries fit in the call's time.
const STARTS_MS = 30_000
// A request the writer's safety filters decline is tried once more on the model before it,
// server-side. The reader has no such fallback.
const FALLBACK_BETA = 'server-side-fallback-2026-07-01'

let fallbackWorks = true

let anthropic: Anthropic | undefined
function client(): Anthropic {
  const apiKey = Deno.env.get('ANTHROPIC_API_KEY')
  if (!apiKey) {
    console.error('claude: the secret ANTHROPIC_API_KEY is not set, so nothing can be asked.')
    throw new ClaudeFailed('The Claude key is not set.')
  }
  anthropic ??= new Anthropic({ apiKey, maxRetries: 1, timeout: STARTS_MS })
  return anthropic
}

const textParts = (parts: string[]): Anthropic.Beta.BetaTextBlockParam[] =>
  parts.filter((t) => t.trim()).map((text) => ({ type: 'text', text }))

/** An entry as Claude reads it: something it can cite, or plain text for a job that can't cite. */
function entryBlock(
  entry: Entry,
  cites: boolean
): Anthropic.Beta.BetaSearchResultBlockParam | Anthropic.Beta.BetaTextBlockParam {
  const content = textParts(entry.text)
  return cites
    ? {
        type: 'search_result',
        source: entry.source,
        title: entry.title,
        content: content.length ? content : [{ type: 'text', text: entry.title }],
        citations: { enabled: true }
      }
    : { type: 'text', text: [entry.title, ...content.map((c) => c.text)].join('\n') }
}

/**
 * Asks Claude. Throws AiOff when the workspace's AI is off, NoCredits when it has used this month's
 * credits, and ClaudeFailed when the request didn't go through. A refusal or a cut answer is not
 * thrown: read `stop`.
 */
export async function claude<T = unknown>(
  request: ClaudeRequest,
  ledger: Ledger
): Promise<ClaudeAnswer<T>> {
  if (!(await ledger.aiOn())) throw new AiOff()
  const room = await ledger.room()
  if (room === 'stopped' || (room === 'out' && !RECORD_JOBS.has(request.job))) {
    throw new NoCredits()
  }
  if (room === 'busy') throw new ClaudeFailed('Whyspace has made too many AI calls for now.', 429)

  const model = MODELS[request.model]
  const effort = request.effort ?? (request.model === 'writer' ? 'low' : undefined)
  const cites = !request.schema
  const tools = request.schema ? [] : (request.tools ?? [])
  // Everything Claude is given to read, by source. A citation of anything else is dropped.
  const given = new Map<string, string>()

  const turns: Turn[] = request.messages?.length
    ? request.messages
    : [{ role: 'user', text: request.prompt ?? '' }]
  // The record goes first, in front of the first turn, with the cache's mark on its last part:
  // everything up to there is the same from one question to the next.
  const record = (request.record ?? []).map((entry) => {
    given.set(entry.source, entry.title)
    return entryBlock(entry, cites)
  })
  if (record.length) record[record.length - 1].cache_control = { type: 'ephemeral' }
  const messages: Anthropic.Beta.BetaMessageParam[] = turns.map((turn, i) => ({
    role: turn.role,
    content: i === 0 ? [...record, { type: 'text', text: turn.text }] : turn.text
  }))

  const used: Usage = {
    model,
    input: 0,
    cacheWrite: 0,
    cacheRead: 0,
    output: 0,
    requests: 0,
    costUsd: 0
  }
  const logged = (outcome: Outcome): Promise<string | null> =>
    ledger.log({
      ...used,
      costUsd: Math.round(used.costUsd * 1e6) / 1e6,
      job: request.job,
      promptVersion: `${HOUSE_VERSION}+${request.promptVersion}`,
      outcome,
      run: request.run ?? null
    })

  // A job may give the call less time, never more.
  const limit = Math.min(
    typeof request.deadlineMs === 'number' && Number.isFinite(request.deadlineMs)
      ? request.deadlineMs
      : DEADLINE_MS,
    DEADLINE_MS
  )
  const deadline = new AbortController()
  const timer = setTimeout(() => deadline.abort(), Math.max(limit, 0))
  try {
    // With no time left the call fails before it asks, and is logged like any other failure.
    if (limit <= 0) throw new ClaudeFailed('No time was left for this call.')
    for (let round = 0; ; round++) {
      const ask = (withFallback: boolean): Promise<Anthropic.Beta.BetaMessage> => {
        const stream = client().beta.messages.stream(
          {
            model,
            max_tokens: request.maxTokens ?? MAX_TOKENS,
            system: [
              { type: 'text', text: HOUSE_RULES },
              { type: 'text', text: request.system, cache_control: { type: 'ephemeral' } }
            ],
            messages,
            ...(tools.length && {
              tools: tools.map((t) => ({
                name: t.name,
                description: t.description,
                input_schema: { type: 'object' as const, ...t.input }
              }))
            }),
            ...((effort || request.schema) && {
              output_config: {
                ...(effort && { effort }),
                ...(request.schema && {
                  format: { type: 'json_schema' as const, schema: request.schema }
                })
              }
            }),
            ...(withFallback && { betas: [FALLBACK_BETA], fallbacks: 'default' as const })
          },
          { signal: deadline.signal }
        )
        if (request.onText) stream.on('text', (delta) => request.onText?.(delta))
        return stream.finalMessage()
      }
      let message: Anthropic.Beta.BetaMessage
      const withFallback = request.model === 'writer' && fallbackWorks
      try {
        message = await ask(withFallback)
      } catch (e) {
        // The fallback is a beta. If Claude won't take a request with it, the request goes again
        // without it. If that works, every request after goes without it too: a declined
        // question then simply stays declined. If it fails as well, the fallback wasn't why.
        if (!(e instanceof Anthropic.BadRequestError && withFallback)) throw e
        message = await ask(false)
        fallbackWorks = false
        console.error(
          'claude: a request with the fallback was rejected, so they go without.',
          e.message
        )
      }
      count(used, message, model)

      // Claude's safety filters declined, on the fallback too. Whatever came before isn't an answer.
      if (message.stop_reason === 'refusal') {
        console.error(`claude: ${request.job} was declined (${message.stop_details?.category}).`)
        const usageId = await logged('refused')
        return { text: '', data: null, citations: [], usage: used, usageId, stop: 'refused' }
      }

      // After a fallback, the tool calls to run are the second model's.
      const handover = message.content.findLastIndex((b) => b.type === 'fallback')
      const calls = message.content.filter(
        (b, i): b is Anthropic.Beta.BetaToolUseBlock => b.type === 'tool_use' && i > handover
      )
      if (message.stop_reason === 'tool_use' && calls.length && round <= TOOL_ROUNDS) {
        // What Claude wrote goes back as it came, its thinking included. From before a fallback,
        // only the words go back.
        messages.push({
          role: 'assistant',
          content: message.content.filter(
            (b, i) =>
              i >= handover || !['thinking', 'redacted_thinking', 'tool_use'].includes(b.type)
          ) as unknown as Anthropic.Beta.BetaContentBlockParam[]
        })
        const results: Anthropic.Beta.BetaToolResultBlockParam[] = []
        for (const call of calls) {
          const input = (call.input && typeof call.input === 'object' ? call.input : {}) as Record<
            string,
            unknown
          >
          request.onTool?.(call.name, input)
          const answer = await runTool(tools, call.name, input, round >= TOOL_ROUNDS)
          if ('entries' in answer) {
            for (const entry of answer.entries) given.set(entry.source, entry.title)
            results.push({
              type: 'tool_result',
              tool_use_id: call.id,
              content: answer.entries.map(
                (entry) => entryBlock(entry, true) as Anthropic.Beta.BetaSearchResultBlockParam
              )
            })
          } else if ('text' in answer) {
            results.push({ type: 'tool_result', tool_use_id: call.id, content: answer.text })
          } else {
            results.push({
              type: 'tool_result',
              tool_use_id: call.id,
              content: answer.error,
              is_error: true
            })
          }
        }
        messages.push({ role: 'user', content: results })
        continue
      }

      // The answer is every word Claude wrote. After a fallback, the second model carries on from
      // what the first had written, so both parts belong to it.
      let text = ''
      const citations: Citation[] = []
      for (const block of message.content) {
        if (block.type !== 'text') continue
        text += block.text
        for (const c of block.citations ?? []) {
          if (c.type !== 'search_result_location') continue
          const title = given.get(c.source)
          if (title === undefined || citations.some((x) => x.source === c.source)) continue
          citations.push({ source: c.source, title, quote: c.cited_text })
        }
      }
      const stop = ['end_turn', 'stop_sequence'].includes(message.stop_reason ?? '') ? 'end' : 'cut'
      let data: T | null = null
      if (request.schema && stop === 'end') {
        try {
          data = JSON.parse(text) as T
        } catch {
          console.error(`claude: ${request.job} answered outside its shape.`)
        }
      }
      const usageId = await logged(stop)
      return { text: text.trim(), data, citations, usage: used, usageId, stop }
    }
  } catch (e) {
    if (e instanceof AiOff) throw e
    const status = e instanceof Anthropic.APIError ? e.status : undefined
    // The reason goes to the log, never to the person: it can hold the request's own words.
    console.error(
      `claude: ${request.job} failed`,
      status ?? '',
      e instanceof Error ? `${e.name}: ${e.message}` : e
    )
    await logged('failed')
    throw e instanceof ClaudeFailed ? e : new ClaudeFailed('Claude could not be reached.', status)
  } finally {
    clearTimeout(timer)
  }
}

/** Runs the tool Claude named. A name that only differs by its capitals still finds its tool. */
async function runTool(
  tools: Tool[],
  name: string,
  input: Record<string, unknown>,
  spent: boolean
): Promise<ToolAnswer> {
  if (spent) return { error: 'That is as many as one answer can use. Answer from what you have.' }
  const tool =
    tools.find((t) => t.name === name) ??
    tools.find((t) => t.name.toLowerCase() === name.toLowerCase())
  if (!tool)
    return {
      error: `There is no tool called ${name}. The tools are: ${tools.map((t) => t.name).join(', ')}.`
    }
  try {
    return await tool.run(input)
  } catch (e) {
    console.error(`claude: the tool ${tool.name} failed`, e)
    return { error: 'That did not work. Answer from what you have.' }
  }
}

type Attempt = {
  model: string | null
  input_tokens: number
  output_tokens: number
  cache_creation_input_tokens: number | null
  cache_read_input_tokens: number | null
  cache_creation: { ephemeral_1h_input_tokens: number } | null
}

/**
 * Adds one answer's tokens and cost. With a fallback, each attempt is listed with the model that
 * ran it, and each is charged at that model's price.
 */
function count(used: Usage, message: Anthropic.Beta.BetaMessage, requested: string): void {
  used.requests += 1
  used.model = message.model
  const attempts = (message.usage.iterations ?? []).filter(
    (
      i
    ): i is
      Anthropic.Beta.BetaMessageIterationUsage | Anthropic.Beta.BetaFallbackMessageIterationUsage =>
      i.type === 'message' || i.type === 'fallback_message'
  )
  const parts: Attempt[] = attempts.length ? attempts : [{ ...message.usage, model: message.model }]
  for (const u of parts) {
    const input = u.input_tokens ?? 0
    const write = u.cache_creation_input_tokens ?? 0
    const read = u.cache_read_input_tokens ?? 0
    const output = u.output_tokens ?? 0
    const write1h = Math.min(write, u.cache_creation?.ephemeral_1h_input_tokens ?? 0)
    const price = priceOf(u.model ?? requested, input + write + read)
    used.input += input
    used.cacheWrite += write
    used.cacheRead += read
    used.output += output
    used.costUsd +=
      (input * price.input +
        (write - write1h) * price.cacheWrite +
        write1h * price.cacheWrite1h +
        read * price.cacheRead +
        output * price.output) /
      1e6
  }
}
