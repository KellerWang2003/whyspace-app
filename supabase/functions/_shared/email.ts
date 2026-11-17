// The emails Whyspace sends itself, through Resend.
//
// Supabase's sign-in system sends the account emails (confirm your email, reset
// your password, change your email) from its own templates in supabase/templates.
// Everything else comes through here, from an Edge Function, because this is
// where the Resend key lives. The app never holds it.
//
// Every email has the same look: what happened, who it's from, and one button.
// Nothing is tracked, and every link opens the web app.
//
// Secrets and settings (Edge Function secrets on Supabase):
//   RESEND_API_KEY  a sending-only key for mail.whyspace.app
//   EMAIL_FROM      optional, default "Whyspace <noreply@mail.whyspace.app>"
//   APP_URL         optional, default https://app.whyspace.app
//   RESEND_API_URL  optional, only for tests that stand in for Resend

export type Email = {
  to: string
  subject: string
  /** The heading, usually the subject's own words. */
  title: string
  /** One or two short sentences, as plain text. */
  lines: string[]
  button?: { label: string; url: string }
  /** A small gray line under the button, like who an invite is for. */
  footnote?: string
  /** Where a reply goes, like whoever sent the invite. */
  replyTo?: string
  /** Sending again with the same key within a day doesn't send a second email. */
  idempotencyKey?: string
}

export type Sent = { ok: true; id: string } | { ok: false; error: string }

const RESEND_URL = (Deno.env.get('RESEND_API_URL') ?? 'https://api.resend.com').replace(/\/+$/, '')
const FROM = Deno.env.get('EMAIL_FROM') ?? 'Whyspace <noreply@mail.whyspace.app>'
const APP_URL = (Deno.env.get('APP_URL') ?? 'https://app.whyspace.app').replace(/\/+$/, '')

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
// an email can't read the app's stylesheet: layer, paper, ink, gray and Forest.
const LAYER = '#f0f0ec'
const PAPER = '#fdfdfc'
const INK = '#171717'
const GRAY = '#737373'
const FOREST = '#40542e'
// Geist Serif and Instrument Sans don't load in most inboxes, so each falls back to the closest font there.
const SERIF = "'Geist Serif', Georgia, 'Times New Roman', serif"
const SANS = "'Instrument Sans', -apple-system, 'Segoe UI', Helvetica, Arial, sans-serif"

/** The email as a page and as plain text. Exported so the account templates use the same look. */
export function renderEmail(
  email: Pick<Email, 'subject' | 'title' | 'lines' | 'button' | 'footnote'>
): {
  html: string
  text: string
} {
  const lines = email.lines
    .map(
      (line) =>
        `<p style="margin:0 0 12px;font-family:${SANS};font-size:15px;line-height:24px;color:${INK};">${escapeHtml(line)}</p>`
    )
    .join('')
  const button = email.button
    ? `<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:20px 0 0;"><tr><td style="border-radius:12px;background:${FOREST};"><a href="${escapeHtml(email.button.url)}" style="display:inline-block;padding:10px 18px;font-family:${SANS};font-size:15px;line-height:20px;font-weight:500;color:${PAPER};text-decoration:none;border-radius:12px;">${escapeHtml(email.button.label)}</a></td></tr></table>`
    : ''
  const footnote = email.footnote
    ? `<p style="margin:20px 0 0;font-family:${SANS};font-size:13px;line-height:20px;color:${GRAY};">${escapeHtml(email.footnote)}</p>`
    : ''

  const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="color-scheme" content="light only">
<title>${escapeHtml(email.subject)}</title>
</head>
<body style="margin:0;padding:0;background:${LAYER};">
<div style="display:none;max-height:0;overflow:hidden;opacity:0;color:${LAYER};">${escapeHtml(email.lines[0] ?? '')}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background:${LAYER};">
<tr><td align="center" style="padding:32px 16px;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:480px;">
<tr><td style="padding:0 4px 16px;font-family:${SERIF};font-size:20px;line-height:28px;color:${INK};">Whyspace</td></tr>
<tr><td style="background:${PAPER};border-radius:16px;padding:32px;">
<h1 style="margin:0 0 12px;font-family:${SERIF};font-size:24px;line-height:32px;font-weight:400;color:${INK};">${escapeHtml(email.title)}</h1>
${lines}${button}${footnote}
</td></tr>
<tr><td style="padding:16px 4px 0;font-family:${SANS};font-size:13px;line-height:20px;color:${GRAY};">Whyspace remembers what your team decided and why.</td></tr>
</table>
</td></tr>
</table>
</body>
</html>`

  const text = [
    email.title,
    '',
    ...email.lines,
    ...(email.button ? ['', `${email.button.label}: ${email.button.url}`] : []),
    ...(email.footnote ? ['', email.footnote] : []),
    '',
    'Whyspace remembers what your team decided and why.'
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
