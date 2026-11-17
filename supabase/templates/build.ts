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
  // Someone creates an account without an invite, which is closed for now. Goes to the new person.
  'confirm-signup': {
    subject: 'Confirm your email',
    title: 'Confirm your email',
    lines: ['Confirm {{ .Email }} to finish creating your Whyspace account.'],
    button: { label: 'Confirm email', url: '{{ .ConfirmationURL }}' },
    footnote: "If you didn't create a Whyspace account, you can ignore this email."
  },
  // Forgot? on the sign-in page. The link opens the web app to choose a new password.
  'reset-password': {
    subject: 'Reset your password',
    title: 'Reset your password',
    lines: ['Open this link to choose a new password for Whyspace.'],
    button: { label: 'Choose a new password', url: '{{ .ConfirmationURL }}' },
    footnote: "If you didn't ask for this, you can ignore this email."
  },
  // Changing your email in Settings › Profile. Goes to the new address.
  'change-email': {
    subject: 'Confirm your new email',
    title: 'Confirm your new email',
    lines: [
      'Confirm {{ .NewEmail }} as the new email for your Whyspace account. Until you do, you sign in with {{ .Email }}.'
    ],
    button: { label: 'Confirm new email', url: '{{ .ConfirmationURL }}' },
    footnote: "If you didn't ask to change your email, you can ignore this email."
  },
  // After the new address is confirmed. Goes to the old address.
  'email-changed': {
    subject: 'Your email changed',
    title: 'Your email changed',
    lines: ['You now sign in to Whyspace with {{ .Email }} instead of {{ .OldEmail }}.'],
    button: { label: 'Open Whyspace', url: appLink('/today') }
  },
  // After a new password is saved.
  'password-changed': {
    subject: 'Your password changed',
    title: 'Your password changed',
    lines: ['The password for your Whyspace account, {{ .Email }}, was changed.'],
    button: { label: 'Open Whyspace', url: appLink('/today') },
    footnote: "If this wasn't you, reset your password from the sign-in page."
  }
}

const here = new URL('.', import.meta.url)
for (const [name, email] of Object.entries(templates)) {
  await Deno.writeTextFile(new URL(`${name}.html`, here), renderEmail(email).html + '\n')
  console.log(`${name}.html  subject: ${email.subject}`)
}
