// The emails Whyspace sends itself, through Resend.
//
// Supabase's sign-in system sends the account emails (confirm your email, reset
// your password, change your email) from its own templates in supabase/templates.
// Everything else comes through here, from an Edge Function, because this is
// where the Resend key lives. The app never holds it.
//
// Every email has the same look: a gray box with one paper sheet in it, the
// email's own painted spot art at the top left and the logo at the top right, a
// title that says what happened, a line only when it adds something, one Forest
// button when there's something to do (a notice has none), and a footer that says
// why it came. Left aligned. Nothing is tracked, and every link opens the web app. The art and the logo are PNGs the web app
// serves from src/renderer/public/email, flattened onto the paper.
//
// Secrets and settings (Edge Function secrets on Supabase):
//   RESEND_API_KEY  a sending-only key for mail.whyspace.app
//   EMAIL_FROM      optional, default "Whyspace <noreply@mail.whyspace.app>"
//   APP_URL         optional, default https://app.whyspace.app
//   RESEND_API_URL  optional, only for tests that stand in for Resend

/**
 * Each email's painted spot piece, at the size it shows, and the height of the space it sits in.
 * The piece sits at the bottom of that space, 36px above the title. The files are twice as big, for sharp screens.
 */
export const ART = {
  'reset-password': { w: 110, h: 114, slot: 120 },
  'change-email': { w: 145, h: 87, slot: 99 },
  'password-changed': { w: 173, h: 120, slot: 120 },
  'email-changed': { w: 172, h: 73, slot: 81 },
  'confirm-email': { w: 155, h: 100, slot: 100 },
  invited: { w: 113, h: 111, slot: 120 },
  'invited-project': { w: 101, h: 120, slot: 120 },
  'new-owner': { w: 124, h: 102, slot: 120 },
  deleted: { w: 200, h: 51, slot: 68 },
  'tool-connected': { w: 157, h: 80, slot: 80 }
} as const

export type Art = keyof typeof ART

export type Email = {
  to: string
  subject: string
  /** The spot piece above the title. */
  art: Art
  /** What happened, in a few words. */
  title: string
  /** A short line under the title, only when it says something the title doesn't. */
  lines: string[]
  /** Who is already there: up to four faces and a line about them. */
  people?: { names: string[]; line: string }
  /**
   * A one-time code to type into Whyspace, shown big in a gray box under the lines, in place of a
   * button (the sign-up email, Keller, Dec 12).
   */
  code?: string
  /** The one thing to do. A notice, like "Your password changed", has no button. */
  button?: { label: string; url: string }
  /**
   * Some words in the line or the footnote that link somewhere, for a notice whose only action
   * is a just-in-case one, like "reset it now". The plain-text email gives the label and the link.
   */
  link?: { words: string; label: string; url: string }
  /** A small gray line under the button, like how long an invite works. */
  footnote?: string
  /** The footer's first line: why this email came. */
  why: string
  /** Where a reply goes, like whoever sent the invite. */
  replyTo?: string
  /** Sending again with the same key within a day doesn't send a second email. */
  idempotencyKey?: string
}

export type Sent = { ok: true; id: string } | { ok: false; error: string }

const RESEND_URL = (Deno.env.get('RESEND_API_URL') ?? 'https://api.resend.com').replace(/\/+$/, '')
const FROM = Deno.env.get('EMAIL_FROM') ?? 'Whyspace <noreply@mail.whyspace.app>'
const APP_URL = (Deno.env.get('APP_URL') ?? 'https://app.whyspace.app').replace(/\/+$/, '')
/** Where questions go. Every email is sent from noreply@, so the footer names this one. */
const CONTACT = 'hello@whyspace.app'

/** A link into the web app, like appLink('/settings/members', { w: workspaceId }). */
export function appLink(path = '/today', query: Record<string, string> = {}): string {
  const search = new URLSearchParams(query).toString()
  return `${APP_URL}/${search ? `?${search}` : ''}#${path.startsWith('/') ? path : `/${path}`}`
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}

// The theme's colors (src/renderer/src/styles/globals.css), written out because
// an email can't read the app's stylesheet. The page around the box is white,
// like most inboxes.
const WHITE = '#ffffff'
const LAYER = '#f0f0ec'
const PAPER = '#fdfdfc'
const INK = '#171717'
const GRAY = '#6b6b6b'
const FOREST = '#40542e'
// Faces get the painted art's colors, in turn: sky, apricot, leaf, then a warm gray.
const FACES = ['#86b5da', '#f4a65e', '#9dba6c', '#c9c9c2']
// Fraunces and Instrument Sans don't load in most inboxes, so each falls back to the closest font there.
const SERIF = "'Fraunces', Georgia, 'Times New Roman', serif"
const SANS = "'Instrument Sans', -apple-system, 'Segoe UI', Helvetica, Arial, sans-serif"

// Corners are concentric: the gray box is 32, and the sheet sits 8px inside it at 32 - 8 = 24.
// On a phone the box is 28 and the sheet 6px in, at 22.
const STYLE = `
body{margin:0;padding:0;background:${WHITE};-webkit-text-size-adjust:100%}
a{color:inherit}
@media (max-width:480px){
  .ws-page{padding:10px !important}
  .ws-box{border-radius:28px !important}
  .ws-box-in{padding:6px !important}
  .ws-sheet{border-radius:22px !important}
  .ws-sheet-in{padding:24px 18px 26px !important}
  .ws-title{font-size:24px !important;line-height:30px !important}
  .ws-logo{width:24px !important;height:24px !important}
  .ws-foot{padding:16px 24px 24px !important}
}`

function initial(name: string): string {
  return (name.trim()[0] ?? '?').toUpperCase()
}

/** The email as a page and as plain text. Exported so the account templates use the same look. */
export function renderEmail(
  email: Pick<
    Email,
    | 'subject'
    | 'art'
    | 'title'
    | 'lines'
    | 'people'
    | 'code'
    | 'button'
    | 'link'
    | 'footnote'
    | 'why'
  >
): {
  html: string
  text: string
} {
  const art = ART[email.art]
  const p = (style: string, words: string): string => `<p style="margin:0;${style}">${words}</p>`
  // The link's words, the first time they show up, become a link in the same color as the words around them.
  let linked = false
  const withLink = (text: string): string => {
    const words = escapeHtml(text)
    if (!email.link || linked) return words
    const at = words.indexOf(escapeHtml(email.link.words))
    if (at < 0) return words
    linked = true
    const end = at + escapeHtml(email.link.words).length
    return `${words.slice(0, at)}<a href="${escapeHtml(email.link.url)}" style="color:inherit;text-decoration:underline;">${words.slice(at, end)}</a>${words.slice(end)}`
  }

  const lines = email.lines
    .map((line) =>
      p(
        `padding-top:10px;font-family:${SANS};font-size:16px;line-height:26px;color:${INK};`,
        withLink(line)
      )
    )
    .join('')

  const faces = email.people?.names.length
    ? `<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin-top:24px;"><tr>${email.people.names
        .slice(0, 4)
        .map(
          (name, i) =>
            `<td style="padding:0;"><div style="width:28px;height:28px;border-radius:16px;border:2px solid ${PAPER};background:${FACES[i % FACES.length]};${i ? 'margin-left:-8px;' : ''}font-family:${SANS};font-size:13px;line-height:28px;font-weight:500;text-align:center;color:#2b2b27;" title="${escapeHtml(name)}">${escapeHtml(initial(name))}</div></td>`
        )
        .join(
          ''
        )}<td style="padding-left:12px;font-family:${SANS};font-size:14px;line-height:20px;color:${GRAY};">${escapeHtml(email.people.line)}</td></tr></table>`
    : ''

  const button = email.button
    ? `<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin-top:24px;"><tr><td style="border-radius:10px;background:${FOREST};"><a href="${escapeHtml(email.button.url)}" style="display:inline-block;padding:12px 22px;font-family:${SANS};font-size:15px;line-height:20px;font-weight:500;color:${PAPER};text-decoration:none;border-radius:10px;">${escapeHtml(email.button.label)}</a></td></tr></table>`
    : ''

  // Wide spacing between the digits so they read one at a time, and a box that fills the sheet's
  // width, so it's easy to find and to select on a phone.
  const code = email.code
    ? `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin-top:24px;"><tr><td align="center" style="border-radius:14px;background:${LAYER};padding:18px 12px;font-family:${SANS};font-size:32px;line-height:40px;font-weight:500;letter-spacing:0.24em;color:${INK};">${escapeHtml(email.code)}</td></tr></table>`
    : ''

  const footnote = email.footnote
    ? p(
        `padding-top:${email.button || email.code ? 12 : 16}px;font-family:${SANS};font-size:13px;line-height:20px;color:${GRAY};`,
        withLink(email.footnote)
      )
    : ''

  const foot = [
    p('', escapeHtml(email.why)),
    p(
      'padding-top:6px;',
      `<a href="mailto:${CONTACT}" style="color:${GRAY};text-decoration:underline;">${CONTACT}</a>`
    ),
    p(
      `padding-top:18px;font-family:${SERIF};font-size:16px;line-height:22px;color:${INK};`,
      'Whyspace'
    )
  ].join('')

  const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="color-scheme" content="light only">
<meta name="supported-color-schemes" content="light">
<title>${escapeHtml(email.subject)}</title>
<style>${STYLE}</style>
</head>
<body style="margin:0;padding:0;background:${WHITE};">
<div style="display:none;max-height:0;overflow:hidden;opacity:0;color:${WHITE};">${escapeHtml(email.lines[0] ?? email.why)}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background:${WHITE};">
<tr><td align="center" class="ws-page" style="padding:20px 12px;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" class="ws-box" style="max-width:600px;background:${LAYER};border-radius:32px;">
<tr><td class="ws-box-in" style="padding:8px 8px 0;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" class="ws-sheet" style="background:${PAPER};border-radius:24px;">
<tr><td class="ws-sheet-in" align="left" style="padding:36px;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"><tr>
<td valign="bottom" height="${art.slot}" style="height:${art.slot}px;padding:0;"><img src="${APP_URL}/email/${email.art}.png" width="${art.w}" height="${art.h}" alt="" style="display:block;border:0;width:${art.w}px;height:${art.h}px;"></td>
<td valign="top" align="right" width="28" style="width:28px;padding:0;"><img src="${APP_URL}/email/logo.png" width="28" height="28" alt="Whyspace" class="ws-logo" style="display:block;border:0;width:28px;height:28px;"></td>
</tr></table>
<h1 class="ws-title" style="margin:0;padding-top:36px;font-family:${SERIF};font-size:28px;line-height:34px;font-weight:400;letter-spacing:-0.01em;color:${INK};">${escapeHtml(email.title)}</h1>
${lines}${faces}${code}${button}${footnote}
</td></tr>
</table>
</td></tr>
<tr><td class="ws-foot" align="left" style="padding:20px 44px 30px;font-family:${SANS};font-size:12px;line-height:18px;color:${GRAY};">${foot}</td></tr>
</table>
</td></tr>
</table>
</body>
</html>`

  const text = [
    email.title,
    ...(email.lines.length ? ['', ...email.lines] : []),
    ...(email.people?.names.length ? ['', email.people.line] : []),
    ...(email.code ? ['', email.code] : []),
    ...(email.button ? ['', `${email.button.label}: ${email.button.url}`] : []),
    ...(email.footnote ? ['', email.footnote] : []),
    ...(email.link ? ['', `${email.link.label}: ${email.link.url}`] : []),
    '',
    '--',
    email.why,
    `Questions: ${CONTACT}`,
    'Whyspace'
  ].join('\n')

  return { html, text }
}

function payload(email: Email): Record<string, unknown> {
  const { html, text } = renderEmail(email)
  return {
    from: FROM,
    to: [email.to],
    subject: email.subject.replace(/[\r\n]+/g, ' ').slice(0, 200),
    html,
    text,
    ...(email.replyTo ? { reply_to: email.replyTo } : {})
  }
}

// Addresses that never reach anyone: the reserved endings (RFC 2606) that the
// pilot workspace's made-up people use. Nothing is sent to them.
const NOWHERE = /(\.(example|test|invalid|localhost)|[@.]example\.(com|net|org))$/i
const CANT_GET_EMAIL = "This address can't get email."
const NOT_SENT = "The email couldn't be sent."

const wait = (ms: number): Promise<void> => new Promise((done) => setTimeout(done, ms))

/** Resend's name for what went wrong, like rate_limit_exceeded. */
async function errorName(res: Response): Promise<string> {
  const body = await res
    .clone()
    .json()
    .catch(() => null)
  return typeof body?.name === 'string' ? body.name : ''
}

async function post(
  path: string,
  body: unknown,
  idempotencyKey?: string
): Promise<Response | string> {
  const key = Deno.env.get('RESEND_API_KEY')
  if (!key) {
    console.error('RESEND_API_KEY is not set, so no email was sent.')
    return "Email isn't set up yet."
  }
  for (let attempt = 1; ; attempt++) {
    let res: Response
    try {
      res = await fetch(`${RESEND_URL}${path}`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${key}`,
          'Content-Type': 'application/json',
          ...(idempotencyKey ? { 'Idempotency-Key': idempotencyKey.slice(0, 256) } : {})
        },
        body: JSON.stringify(body)
      })
    } catch (e) {
      console.error('Resend could not be reached', e)
      return NOT_SENT
    }
    // Too many requests in one second: wait as long as Resend asks, and try once more.
    if (res.status === 429 && attempt === 1 && (await errorName(res)) === 'rate_limit_exceeded') {
      const seconds = Number(res.headers.get('retry-after'))
      await wait(Math.min(Math.max(Number.isFinite(seconds) ? seconds : 1, 1), 3) * 1000)
      continue
    }
    return res
  }
}

async function problem(res: Response): Promise<string> {
  const name = await errorName(res)
  const detail = await res.text().catch(() => '')
  console.error('Resend refused an email', res.status, detail.slice(0, 500))
  if (name === 'daily_quota_exceeded')
    return "Whyspace can't send more email today. Try again tomorrow."
  if (name === 'monthly_quota_exceeded') return "Whyspace can't send more email this month."
  return NOT_SENT
}

/** Sends one email. Never throws: the result says whether it went out. */
export async function sendEmail(email: Email): Promise<Sent> {
  if (NOWHERE.test(email.to.trim())) return { ok: false, error: CANT_GET_EMAIL }
  const res = await post('/emails', payload(email), email.idempotencyKey)
  if (typeof res === 'string') return { ok: false, error: res }
  if (!res.ok) return { ok: false, error: await problem(res) }
  const data = await res.json().catch(() => ({}))
  return { ok: true, id: typeof data?.id === 'string' ? data.id : '' }
}

/** One after another, so each email gets its own answer. */
async function sendEach(emails: Email[]): Promise<Sent[]> {
  const results: Sent[] = []
  for (const email of emails) results.push(await sendEmail(email))
  return results
}

/**
 * Sends the same news to several people, a hundred per request, and answers for
 * each in the same order. With a key, sending the same list again within a day
 * doesn't send it twice.
 */
export async function sendEmails(emails: Email[], idempotencyKey?: string): Promise<Sent[]> {
  const results: Sent[] = emails.map(() => ({ ok: false, error: CANT_GET_EMAIL }))
  const real = emails
    .map((email, at) => ({ email, at }))
    .filter(({ email }) => !NOWHERE.test(email.to.trim()))

  for (let from = 0; from < real.length; from += 100) {
    const group = real.slice(from, from + 100)
    const put = (sent: Sent[]): void => group.forEach(({ at }, i) => (results[at] = sent[i]))

    if (group.length === 1) {
      put(
        await sendEach([
          { ...group[0].email, idempotencyKey: group[0].email.idempotencyKey ?? idempotencyKey }
        ])
      )
      continue
    }
    const res = await post(
      '/emails/batch',
      group.map(({ email }) => payload(email)),
      idempotencyKey ? `${idempotencyKey}/${from}` : undefined
    )
    if (typeof res === 'string') {
      put(group.map(() => ({ ok: false, error: res })))
    } else if (res.ok) {
      const data = await res.json().catch(() => ({}))
      const sent: { id?: string }[] = Array.isArray(data?.data) ? data.data : []
      put(group.map((_, i) => ({ ok: true, id: sent[i]?.id ?? '' })))
    } else if ([400, 403, 422].includes(res.status)) {
      // One address Resend won't take turns the whole request down, so the rest go one by one.
      await problem(res)
      put(await sendEach(group.map(({ email }) => email)))
    } else {
      const error = await problem(res)
      put(group.map(() => ({ ok: false, error })))
    }
  }
  return results
}
