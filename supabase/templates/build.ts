// Writes the five account emails that Supabase's sign-in system sends, in the
// same look as the emails Whyspace sends itself (functions/_shared/email.ts).
//
// Supabase keeps these templates in its dashboard, so changing a file here
// changes nothing until it is pasted there: README.md says where each one goes.
// The words in {{ }} are filled in by Supabase when it sends the email.
//
//   deno run --allow-env --allow-write=supabase/templates supabase/templates/build.ts

import { appLink, renderEmail } from '../functions/_shared/email.ts'

const templates: Record<string, Parameters<typeof renderEmail>[0]> = {
  // Someone creates an account without an invite. Goes to the new person. A code they type into
  // the app that asked for it, never a link (Keller, Dec 12): they're signed in right there, on
  // the desktop app or the web, with no trip through the browser and no second sign-in, and a mail
  // scanner that opens every link (a school's Outlook) can't use it up. The address has to be
  // proven because invites go to whoever signs in with it. The code's length and how long it
  // works are set in Supabase (Authentication › Sign In / Providers › Email).
  'confirm-signup': {
    subject: 'Your Whyspace code is {{ .Token }}',
    art: 'confirm-email',
    title: 'Here’s your code',
    lines: ['Type it in Whyspace to finish creating your account.'],
    code: '{{ .Token }}',
    footnote: 'It works for an hour.',
    why: "Someone created a Whyspace account with {{ .Email }}. If it wasn't you, ignore this email."
  },
  // Forgot? on the sign-in page. The link opens the web app on Choose a new password, with the
  // link's one-time key after the #, and only saving the password spends it: mail scanners (a
  // school's Outlook) open every link in an email first, and used to spend Supabase's own link
  // (Dec 9). RedirectTo is the web app's address the app asked for (from the desktop app it has
  // ?app=desktop), or the Site URL.
  'reset-password': {
    subject: 'Reset your password',
    art: 'reset-password',
    title: 'Reset your password',
    lines: ['Pick a new one, then sign in with it. The link works once.'],
    button: {
      label: 'Choose a new password',
      url: '{{ .RedirectTo }}#token_hash={{ .TokenHash }}&type=recovery'
    },
    why: "Someone asked to reset the password for {{ .Email }}. If it wasn't you, ignore this email."
  },
  // Changing your email in Settings › Profile. Goes to the new address.
  'change-email': {
    subject: 'Confirm your new email',
    art: 'change-email',
    title: 'Confirm your new email',
    lines: ['Until you do, you still sign in with {{ .Email }}.'],
    button: { label: 'Confirm new email', url: '{{ .ConfirmationURL }}' },
    why: "Someone asked to move a Whyspace account to {{ .NewEmail }}. If it wasn't you, ignore this email."
  },
  // After the new address is confirmed. Goes to the old address.
  'email-changed': {
    subject: 'Your email changed',
    art: 'email-changed',
    title: 'Your email changed',
    lines: ["You now sign in with {{ .Email }}. If that wasn't you, reset your password now."],
    // A notice, so no button: the words link to a new password, just in case.
    link: {
      words: 'reset your password',
      label: 'Reset your password',
      url: appLink('/reset-password')
    },
    why: 'Sent to your old address, {{ .OldEmail }}, so you know.'
  },
  // After a new password is saved.
  'password-changed': {
    subject: 'Your password changed',
    art: 'password-changed',
    title: 'Your password changed',
    lines: ["If that was you, you're all set. If not, reset it now so no one else can get in."],
    // A notice, so no button: the words link to a new password, just in case.
    link: { words: 'reset it now', label: 'Reset your password', url: appLink('/reset-password') },
    why: 'The password for {{ .Email }} changed.'
  }
}

const here = new URL('.', import.meta.url)
for (const [name, email] of Object.entries(templates)) {
  await Deno.writeTextFile(new URL(`${name}.html`, here), renderEmail(email).html + '\n')
  console.log(`${name}.html  subject: ${email.subject}`)
}
