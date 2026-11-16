import { AccountExists, errorText } from './data'

// What went wrong with your account (signing up, a reset, a new email), in a sentence, and which
// field it's about. Supabase's error codes first, with its English messages as a fallback.
export type Problem = {
  text: string
  field?: 'name' | 'email' | 'password' | 'confirm'
  // The email is right but not confirmed yet: the screen offers to send the link again.
  unconfirmed?: boolean
}

export function accountProblem(e: unknown): Problem {
  const code = e && typeof e === 'object' && 'code' in e ? e.code : undefined
  const message = e instanceof Error ? e.message : ''
  if (e instanceof AccountExists || code === 'user_already_exists')
    return { text: 'This email already has an account. Sign in instead.', field: 'email' }
  if (code === 'signup_disabled' || /signups not allowed/i.test(message))
    return { text: 'Whyspace isn’t open to new accounts yet. Ask a teammate to invite you.' }
  if (code === 'email_not_confirmed' || /email not confirmed/i.test(message))
    return { text: 'Confirm your email first.', unconfirmed: true }
  if (code === 'email_exists' || /already been registered/i.test(message))
    return { text: 'Someone else already uses that email.', field: 'email' }
  if (code === 'same_password' || /different from the old password/i.test(message))
    return { text: 'Use a different password from your old one.', field: 'password' }
  if (code === 'weak_password') return { text: errorText(e), field: 'password' }
  if (code === 'email_address_invalid' || /invalid format|validate email|is invalid/i.test(message))
    return { text: 'That email address doesn’t look right.', field: 'email' }
  const wait = message.match(/after (\d+) seconds?/i)
  if (wait) return { text: `Wait ${wait[1]} seconds, then try again.` }
  if (/rate limit/i.test(message) || (typeof code === 'string' && code.includes('rate_limit')))
    return { text: 'Too many tries. Wait a few minutes, then try again.' }
  return { text: errorText(e) }
}
