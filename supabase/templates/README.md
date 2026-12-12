# Account emails

Supabase's sign-in system sends these five emails, through Resend. Supabase keeps them in its dashboard, so changing a file here changes nothing until it is pasted there.

Paste each file's whole contents into the template's body, and set its subject, under **Authentication › Emails**.

| Email | When | Template in the dashboard | Subject | File |
| --- | --- | --- | --- | --- |
| Your code | Someone creates an account without an invite | Confirm sign up | Your Whyspace code is {{ .Token }} | `confirm-signup.html` |
| Reset your password | Forgot? on the sign-in page | Reset password | Reset your password | `reset-password.html` |
| Confirm your new email | Changing your email in Settings › Profile | Change email address | Confirm your new email | `change-email.html` |
| Your email changed | After the new address is confirmed, to the old address | Email address changed (a security notification: turn it on) | Your email changed | `email-changed.html` |
| Your password changed | After a new password is saved | Password changed (a security notification: turn it on) | Your password changed | `password-changed.html` |

## Settings these rely on

Under **Authentication › Sign In / Providers**:

- **Allow new users to sign up** is off for now. Whyspace is invite only: someone gets in through the link in an invite email, and the `join` Edge Function makes their account. Turning it on is one of the three switches that open Whyspace to everyone, listed in `src/renderer/src/lib/invite-only.ts`.
- **Confirm email** is on. Invites are shown to whoever signs in with the invited address, so an address has to be confirmed before it counts. Never turn this off.
- **Secure email change** is off, so only the new address confirms a change and the old one gets "Your email changed". With it on, both addresses get "Confirm your new email" and both links have to be opened.

Under **Authentication › URL Configuration**, the Site URL is `https://app.whyspace.app`. Every link in these emails opens the web app.

Under **Authentication › Emails › SMTP Settings**, the sender is `noreply@mail.whyspace.app`, named Whyspace, through Resend. The emails Whyspace sends itself come from the same address.

The sign-up email has a code, `{{ .Token }}`, and no link (Keller, Dec 12). The person types it on Check your email in the app that asked, desktop or web, and is signed in there (`confirmSignUp` in `lib/data.ts`), with no trip through the browser. The boxes in the app count 6 numbers (`CODE_LENGTH` in `screens/auth.tsx`) and the email says it works for an hour, so under **Authentication › Sign In / Providers › Email**, **Email OTP Length** stays 6 and **Email OTP Expiration** 3600 seconds, or they change together. Paste this template only once the web app and the desktop app that take the code are out: until then, the apps people have only know the link.

The reset email's link is `{{ .RedirectTo }}#token_hash={{ .TokenHash }}&type=recovery`, never `{{ .ConfirmationURL }}` and never a code (`{{ .Token }}`). It opens the web app's Choose a new password with the link's one-time key, and only Save password spends it (`redeemResetKey` in `lib/data.ts`). Supabase's own link is spent the moment anything opens it, and mail scanners, like a school's Outlook, open every link in an email before the person does, so their click found it used (Dec 9). Paste this template only once the web app that reads the key is live on app.whyspace.app.

## Changing them

The words are in `build.ts`, and the look is shared with the emails Whyspace sends itself, in `../functions/_shared/email.ts`. After a change, write the files again and paste them into the dashboard:

```
deno run --allow-env --allow-write=supabase/templates supabase/templates/build.ts
```

Each email shows its own painted spot art and the logo, which the web app serves from `src/renderer/public/email` at `https://app.whyspace.app/email/`. Paste a template only once the web app with those files is live, or its pictures won't load.

"Reset password" in "Your email changed" and "Your password changed" opens the web app's reset page (`#/reset-password`), signed in or not.

The emails about a workspace (invites, a new owner, a deleted workspace) aren't here. The `workspace` Edge Function sends those.
