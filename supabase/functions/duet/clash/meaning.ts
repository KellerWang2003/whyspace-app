// What a decision means, as numbers the database can measure the distance between (pgvector).
//
// Only a project with more than 1,000 confirmed decisions needs it. There the check reads the
// decision's own thread, the ones linked to it and the 200 closest by meaning, instead of all of
// them. The model is gte-small, which runs inside Supabase's Edge Functions: it needs no key,
// costs nothing, and the words never leave Supabase.
//
// Null when a meaning can't be made (the model isn't there, or it failed). The check then reads
// every confirmed decision rather than fall back on shared words.

type Session = {
  run(input: string, options: { mean_pool: boolean; normalize: boolean }): Promise<unknown>
}
type Runtime = { ai?: { Session?: new (model: string) => Session } }

// How many numbers gte-small gives, the same as decision_meanings.meaning holds.
const SIZE = 384
// gte-small reads about 512 tokens: a decision's title and the start of a long why.
const MOST = 1500

let session: Session | null | undefined

function model(): Session | null {
  if (session !== undefined) return session
  try {
    const Model = (globalThis as { Supabase?: Runtime }).Supabase?.ai?.Session
    session = Model ? new Model('gte-small') : null
  } catch (e) {
    console.error('clash: the meaning model could not be opened', e)
    session = null
  }
  return session
}

/** The meaning of a text, in pgvector's writing ("[0.1,0.2,…]"), or null. */
export async function meaningOf(text: string): Promise<string | null> {
  const words = text.replace(/\s+/g, ' ').trim().slice(0, MOST)
  const gte = words ? model() : null
  if (!gte) return null
  try {
    const out = await gte.run(words, { mean_pool: true, normalize: true })
    if (!Array.isArray(out) || out.length !== SIZE) return null
    if (!out.every((n) => typeof n === 'number' && Number.isFinite(n))) return null
    return `[${out.map((n: number) => Number(n.toFixed(6))).join(',')}]`
  } catch (e) {
    console.error('clash: a meaning could not be made', e)
    return null
  }
}
