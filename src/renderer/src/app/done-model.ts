import {
  ME,
  PEOPLE,
  PROJECTS,
  decisionById,
  useDataVersion,
  type Decision,
  type DuetLine
} from '@/lib/workspace'
import { useStore } from '@/lib/store'
import { SURE_LABEL, sureOf, duetOf, type Sure } from './duet'
import { chatById, chatOfLine, useChats, type Chat, type ChatMsg } from './chats-model'
import type { DoneSort } from './decided-state'
import { first } from './duet-state'

// Done for you (Keller, Nov 23): everything your Duet did for you, by where it happened. A touch point is a place
// the Duet answers for you: chats (in Whyspace, or Slack), artifacts (comments in Figma or a doc), decisions (an
// earlier decision it took into your work) and AI tools (Claude, ChatGPT). Questions it couldn't answer aren't
// here: they wait in Today.
export type Touch = 'chats' | 'artifacts' | 'decisions' | 'ai'
export const TOUCHES: { value: Touch; label: string }[] = [
  { value: 'chats', label: 'Chats' },
  { value: 'artifacts', label: 'Artifacts' },
  { value: 'decisions', label: 'Decisions' },
  { value: 'ai', label: 'AI tools' }
]

// Where it happened, for its icon: a chat here, Slack, Figma, a doc, an AI tool, or your own work.
export type Place = 'whyspace' | 'Slack' | 'Figma' | 'doc' | 'Claude' | 'ChatGPT' | 'work'

export type Done = {
  id: string
  // answered: from a decision of yours. passed: you confirmed the decision that answers it, and it passed that on.
  // precedent: it took an earlier decision into your work.
  kind: 'answered' | 'passed' | 'precedent'
  touch: Touch
  place: Place
  // The teammate who asked (you, for what it took into your work).
  who: string
  // What was asked, in their words; for a precedent, what it took.
  question: string
  // What your Duet said.
  answer: string
  decision?: Decision
  project: string
  // "In Marketing team", "In your chat with Kelly", "Slack · DM", "In your work".
  where: string
  chat?: Chat
  // The question's message in that chat, and your Duet's reply under it.
  asked?: ChatMsg
  reply?: ChatMsg
  sure: Sure
  when: string
  at: string
  day: DuetLine['day']
}

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1)
const sentence = (s: string) => {
  const t = cap(s.trim())
  return /[.!?]$/.test(t) ? t : `${t}.`
}

function placeOf(where?: string): { place: Place; touch: Touch } {
  const w = (where ?? '').toLowerCase()
  if (w.includes('slack')) return { place: 'Slack', touch: 'chats' }
  if (w.includes('figma')) return { place: 'Figma', touch: 'artifacts' }
  if (/(doc|notion|google)/.test(w)) return { place: 'doc', touch: 'artifacts' }
  if (w.includes('chatgpt')) return { place: 'ChatGPT', touch: 'ai' }
  if (w.includes('claude')) return { place: 'Claude', touch: 'ai' }
  return { place: 'whyspace', touch: 'chats' }
}

const chatWhere = (who: string, chat: Chat) =>
  chat.kind === 'dm' ? `In your chat with ${first(who)}` : `In ${chat.name}`

// A question your Duet answered in a chat isn't always tied to its line: then it's the teammate's message with the
// same words that your Duet replied to.
const same = (a?: string, b?: string) =>
  !!a &&
  !!b &&
  a
    .replace(/^@\S+\s*/, '')
    .trim()
    .toLowerCase() === b.trim().toLowerCase()
const askedAs = (m: ChatMsg, l: DuetLine) => !m.duet && m.who === l.who && same(m.text, l.message)
function chatAskedIn(l: DuetLine, chats: Chat[]): Chat | undefined {
  if (!l.message) return undefined
  return chats.find((c) =>
    c.msgs.some((m) => askedAs(m, l) && c.msgs.some((r) => r.duet && r.replyTo === m.id))
  )
}

// Everything your Duet did for you, latest first. It reads the same log as Today's Handled and the chats' folds.
export function useDoneForYou(): Done[] {
  useDataVersion()
  const chats = useChats()
  const { confirmed } = useStore()
  const out: Done[] = []
  for (const l of duetOf(ME.id)) {
    const d = decisionById(l.decision)
    if (l.kind === 'precedent') {
      // "blue for the promo title card, from Trevor's brand decision": what it took, and what it followed.
      const [took] = l.text.split(/,\s*from\s/i)
      out.push({
        id: l.id,
        kind: 'precedent',
        touch: 'decisions',
        place: 'work',
        who: ME.id,
        question: cap(took),
        answer: 'Took it into your work.',
        decision: d,
        project: l.project,
        where: 'In your work',
        sure: sureOf(l),
        when: l.when,
        at: l.at,
        day: l.day
      })
      continue
    }
    const passed =
      l.kind === 'asked' &&
      !l.answer &&
      !!d &&
      (!!confirmed[d.id] || ['conf', 'chg'].includes(d.status))
    if (l.kind !== 'answered' && !passed) continue
    const chat = chatById(chatOfLine(l)) ?? chatAskedIn(l, chats)
    const asked = chat?.msgs.find((m) => m.ask === l.id) ?? chat?.msgs.find((m) => askedAs(m, l))
    const reply = asked && chat?.msgs.find((m) => m.duet && m.replyTo === asked.id)
    const { place, touch } = chat
      ? { place: 'whyspace' as Place, touch: 'chats' as Touch }
      : placeOf(l.where)
    out.push({
      id: l.id,
      kind: passed ? 'passed' : 'answered',
      touch,
      place,
      who: l.who,
      question: sentence(l.message ?? asked?.text ?? l.text),
      answer: reply?.text ?? (passed ? sentence(d!.title) : sentence(l.text)),
      decision: d,
      project: l.project,
      where: chat ? chatWhere(l.who, chat) : (l.where ?? ''),
      chat,
      asked,
      reply,
      sure: passed ? 'sure' : sureOf(l),
      when: l.when,
      at: l.at,
      day: l.day
    })
  }
  return out.sort((a, b) => b.at.localeCompare(a.at))
}

// The ways to sort it (Keller, Nov 24). Each sort brings its own headings: the day, how sure your Duet was, who asked,
// or the project. Inside a heading, newest first. Kinds of place aren't a sort: the tabs split by those.
export const DONE_SORTS: { value: DoneSort; label: string }[] = [
  { value: 'newest', label: 'Newest' },
  { value: 'oldest', label: 'Oldest' },
  { value: 'doubt', label: 'Least sure' },
  { value: 'who', label: 'Who asked' },
  { value: 'project', label: 'Project' }
]

export type DoneGroup = { key: string; title: string; list: Done[] }

const DAYS = [
  { key: 'today', title: 'Today' },
  { key: 'yesterday', title: 'Yesterday' },
  { key: 'earlier', title: 'Earlier' }
]
const DOUBT = (['unsure', 'fairly', 'sure'] as const).map((k) => ({ key: k, title: SURE_LABEL[k] }))
const byTitle = (a: { title: string }, b: { title: string }) => a.title.localeCompare(b.title)

// `items` come newest first, as useDoneForYou gives them.
export function groupDone(items: Done[], sort: DoneSort): DoneGroup[] {
  const into = (heads: { key: string; title: string }[], keyOf: (x: Done) => string) =>
    heads
      .map((h) => ({ ...h, list: items.filter((x) => keyOf(x) === h.key) }))
      .filter((g) => g.list.length)
  const keys = (keyOf: (x: Done) => string) => [...new Set(items.map(keyOf))]
  switch (sort) {
    case 'oldest':
      return into(DAYS, (x) => x.day)
        .reverse()
        .map((g) => ({ ...g, list: [...g.list].reverse() }))
    case 'doubt':
      return into(DOUBT, (x) => x.sure)
    case 'who': {
      // People by name; what your Duet took into your own work comes last, as yours.
      const people = keys((x) => x.who)
        .filter((id) => id !== ME.id)
        .map((id) => ({ key: id, title: PEOPLE[id]?.name ?? 'Someone' }))
        .sort(byTitle)
      return into([...people, { key: ME.id, title: 'You' }], (x) => x.who)
    }
    case 'project':
      return into(
        keys((x) => x.project)
          .map((id) => ({ key: id, title: PROJECTS.find((p) => p.id === id)?.name ?? 'A project' }))
          .sort(byTitle),
        (x) => x.project
      )
    default:
      return into(DAYS, (x) => x.day)
  }
}

// Chats' Replied for you: only answers in a chat in Whyspace (Slack's stay in Done for you).
export function useRepliedForYou(): Done[] {
  return useDoneForYou().filter((x) => !!x.chat)
}

// The chats where a decision came up before your Duet used it: messages that show it or that it was caught from,
// with the message before each for context. Oldest first, at most two places.
export function talkedAbout(d: Decision, chats: Chat[]): { chat: Chat; msgs: ChatMsg[] }[] {
  const out: { chat: Chat; msgs: ChatMsg[] }[] = []
  for (const chat of chats) {
    const i = chat.msgs.findIndex((m) => !m.duet && (m.cards?.includes(d.id) || m.caught === d.id))
    if (i < 0) continue
    const before = chat.msgs[i - 1]
    const msgs = [...(before && !before.duet && before.text.trim() ? [before] : []), chat.msgs[i]]
    out.push({ chat, msgs: msgs.filter((m) => m.text.trim()) })
  }
  return out
    .filter((x) => x.msgs.length)
    .sort((a, b) => a.msgs[0].at.localeCompare(b.msgs[0].at))
    .slice(0, 2)
}
