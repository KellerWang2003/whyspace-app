// Clash emails (Keller, Dec 8 2026, UX audit fix 8), built and kept off until Keller turns them on.
// The database owes the person whose decision a clash goes against one email once both people see
// the clash, and it's due ten minutes later if they still haven't seen it in Whyspace. While
// Whyspace is open, the app asks every five minutes whether one is due in your projects (never in
// the overlay), and only when one is does it ask the clash-emails function to send what's due. While
// clash emails are off none is ever due, so the function is never asked.
import { clashEmailsWaiting, sendClashEmails } from '@/lib/data'

const FIRST_MS = 60_000
const EVERY_MS = 5 * 60_000

let asking = false

async function look(): Promise<void> {
  if (asking) return
  asking = true
  try {
    if ((await clashEmailsWaiting()) > 0) await sendClashEmails()
  } catch {
    // An email is never worth an error on the screen: the next look asks again.
  } finally {
    asking = false
  }
}

/** Starts asking. Called once, when the app opens; the answer stops it. */
export function startClashEmails(): () => void {
  const first = window.setTimeout(() => void look(), FIRST_MS)
  const every = window.setInterval(() => void look(), EVERY_MS)
  return () => {
    window.clearTimeout(first)
    window.clearInterval(every)
  }
}
