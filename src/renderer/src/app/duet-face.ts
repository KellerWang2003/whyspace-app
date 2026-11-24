import { useSyncExternalStore } from 'react'
import { toast } from 'sonner'
import { errorText, loadDuetFaces, saveDuetFace } from '@/lib/data'

// Duet faces (Keller picked the painted pebble, Nov 11; seven shapes since Nov 24): every person's Duet has its own face, a watercolor
// pebble in one of the brand's pigments with a small ink face. Each person makes theirs in Duet settings;
// everyone starts with a face picked from their id, so teammates' Duets differ before anyone changes theirs.
// Lavender took the dark green's place, and the shapes went from three near-circles to seven (Keller, Nov 24).
export const PIGMENTS = ['apricot', 'sky', 'rose', 'leaf', 'lavender'] as const
export const SHAPES = ['round', 'note', 'pebble', 'arch', 'triangle', 'drop', 'star'] as const
export const EYES = ['dots', 'happy', 'wide', 'wink'] as const
export const MOUTHS = ['smile', 'flat', 'none'] as const

export type DuetFace = {
  pigment: (typeof PIGMENTS)[number]
  shape: (typeof SHAPES)[number]
  eyes: (typeof EYES)[number]
  mouth: (typeof MOUTHS)[number]
  seed: number
}

// The brand pigments, deepened for Duet faces (Keller, Nov 11: same rule as the count badges). The paint lifts
// a color, so these sit a step more saturated than the flat brand swatches to keep contrast with the face.
export const PIGMENT_HEX: Record<DuetFace['pigment'], string> = {
  apricot: '#EE8A35',
  sky: '#4F92BE',
  rose: '#E3628F',
  leaf: '#4F8530',
  lavender: '#8467C0'
}

function hash(s: string) {
  let h = 7
  for (const c of s) h = (h * 31 + c.charCodeAt(0)) >>> 0
  return h
}
// n is never negative: the hash is unsigned, so it shifts with >>> (a signed >> made some ids pick nothing, Nov 17).
const pick = <T>(list: readonly T[], n: number) => list[Math.abs(n) % list.length]

export function startFace(id: string): DuetFace {
  const h = hash(id)
  return {
    pigment: pick(PIGMENTS, h),
    shape: pick(SHAPES, h >>> 5),
    eyes: pick(EYES, h >>> 7),
    // A starting face always has a mouth. No mouth is yours to pick in the face maker (Keller, Nov 17).
    mouth: pick(MOUTHS, h >>> 9) === 'none' ? 'smile' : pick(MOUTHS, h >>> 9),
    seed: (h % 40) + 1
  }
}

export function shuffleFace(): DuetFace {
  const r = () => Math.floor(Math.random() * 1000)
  return {
    pigment: pick(PIGMENTS, r()),
    shape: pick(SHAPES, r()),
    eyes: pick(EYES, r()),
    mouth: pick(MOUTHS, r()),
    seed: (r() % 40) + 1
  }
}

// Faces are saved on each person's account (profiles.duet_face), so teammates and your other
// devices see the face you made. Anyone who never changed theirs keeps the face picked from their id.
// Until the database keeps faces (its migration hasn't run), yours is remembered on this computer,
// as it was before; a face made that way moves to your account the first time it can.
const KEY = 'whyspace-duet-face'
type Faces = Record<string, Partial<DuetFace>>
const listeners = new Set<() => void>()

function readLocal(): Faces {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? 'null')
    if (v && typeof v === 'object' && !Array.isArray(v)) return (v.faces ?? v) as Faces
  } catch {
    // Storage blocked or unreadable: everyone keeps their starting face.
  }
  return {}
}
function writeLocal(next: Faces) {
  try {
    localStorage.setItem(KEY, JSON.stringify(next))
  } catch {
    // Storage blocked: the face lasts for this visit.
  }
}

// Only what a face can be, so a saved face from a newer or older app never draws wrong.
function cleanFace(v: unknown): Partial<DuetFace> | null {
  if (!v || typeof v !== 'object') return null
  const f = v as Record<string, unknown>
  const out: Partial<DuetFace> = {}
  if (PIGMENTS.includes(f.pigment as DuetFace['pigment']))
    out.pigment = f.pigment as DuetFace['pigment']
  // A face saved in the dark green before it went (Nov 24) is lavender now.
  else if (f.pigment === 'forest') out.pigment = 'lavender'
  if (SHAPES.includes(f.shape as DuetFace['shape'])) out.shape = f.shape as DuetFace['shape']
  if (EYES.includes(f.eyes as DuetFace['eyes'])) out.eyes = f.eyes as DuetFace['eyes']
  if (MOUTHS.includes(f.mouth as DuetFace['mouth'])) out.mouth = f.mouth as DuetFace['mouth']
  if (typeof f.seed === 'number' && f.seed >= 1 && f.seed <= 40) out.seed = Math.round(f.seed)
  return Object.keys(out).length ? out : null
}

let local = readLocal()
// What the database said, or null while it can't keep faces.
let saved: Faces | null = null
// Your face while it's saving: shown at once, and a load that lands meanwhile doesn't undo it.
const pending = new Map<string, Partial<DuetFace> | null>()
let faces: Faces = local

function publish() {
  const base = saved ?? local
  const next: Faces = { ...base }
  for (const [id, f] of pending) {
    if (f) next[id] = f
    else delete next[id]
  }
  faces = next
  for (const listener of listeners) listener()
}

// Loads everyone's saved faces. Runs each time the workspace loads. If the database can't keep
// faces yet, it stops asking until the app opens again.
let unkept = false
export async function loadFaces(meId: string): Promise<void> {
  if (unkept) return
  const rows = await loadDuetFaces().catch(() => undefined)
  if (rows === undefined) return
  if (rows === null) {
    unkept = true
    saved = null
    return publish()
  }
  const next: Faces = {}
  for (const [id, v] of Object.entries(rows)) {
    const f = cleanFace(v)
    if (f) next[id] = f
  }
  saved = next
  // A face made on this computer before faces were saved moves to your account once.
  const mine = local[meId] && cleanFace(local[meId])
  if (meId && mine && !next[meId] && !pending.has(meId)) {
    const rest = { ...local }
    delete rest[meId]
    local = rest
    writeLocal(local)
    store(meId, { ...faceOf(meId), ...mine })
  }
  publish()
}

// Saves a face a moment after the last change, so Shuffle pressed a few times saves once.
const timers = new Map<string, ReturnType<typeof setTimeout>>()
function store(id: string, face: Partial<DuetFace> | null) {
  pending.set(id, face)
  if (!saved) {
    // The database can't keep faces yet: this computer remembers it.
    const next = { ...local }
    if (face) next[id] = face
    else delete next[id]
    local = next
    writeLocal(local)
    pending.delete(id)
    return publish()
  }
  publish()
  clearTimeout(timers.get(id))
  timers.set(
    id,
    setTimeout(() => {
      const f = pending.get(id) ?? null
      saveDuetFace(id, f ? { ...startFace(id), ...f } : null).then(
        () => {
          if (pending.get(id) !== f) return
          if (saved) {
            const next = { ...saved }
            if (f) next[id] = f
            else delete next[id]
            saved = next
          }
          pending.delete(id)
          publish()
        },
        (e) => {
          if (pending.get(id) !== f) return
          pending.delete(id)
          publish()
          toast.error(errorText(e))
        }
      )
    }, 400)
  )
}

export const faceOf = (id: string): DuetFace => ({ ...startFace(id), ...faces[id] })
export const setDuetFace = (id: string, face: Partial<DuetFace>) =>
  store(id, { ...faceOf(id), ...face })
export const resetDuetFace = (id: string) => store(id, null)
// Someone else signed in: nothing of the last person's stays.
export function resetFaces() {
  saved = null
  unkept = false
  pending.clear()
  local = readLocal()
  publish()
}

function subscribe(listener: () => void) {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

export function useDuetFaces() {
  return useSyncExternalStore(subscribe, () => faces)
}

// A person's face, live. Read it from the hook's value (not faceOf), so the React Compiler redraws it when it changes.
export function useDuetFace(id: string): DuetFace {
  const all = useDuetFaces()
  return { ...startFace(id), ...all[id] }
}
