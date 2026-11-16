# Account emails

Supabase's sign-in system sends these five emails, through Resend. Supabase keeps them in its dashboard, so changing a file here changes nothing until it is pasted there.

Paste each file's whole contents into the template's body, and set its subject, under **Authentication › Emails**.

| Email | When | Template in the dashboard | Subject | File |
| --- | --- | --- | --- | --- |
| Confirm your email | Someone signs up | Confirm sign up | Confirm your email | `confirm-signup.html` |
| Reset your password | Forgot? on the sign-in page | Reset password | Reset your password | `reset-password.html` |
| Confirm your new email | Changing your email in Settings › Profile | Change email address | Confirm your new email | `change-email.html` |
| Your email changed | After the new address is confirmed, to the old address | Email address changed (a security notification: turn it on) | Your email changed | `email-changed.html` |
| Your password changed | After a new password is saved | Password changed (a security notification: turn it on) | Your password changed | `password-changed.html` |

## Settings these rely on

Under **Authentication › Sign In / Providers**:

- **Allow new users to sign up** is on, so anyone can create an account and a workspace.
- **Confirm email** is on. Invites are shown to whoever signs in with the invited address, so an address has to be confirmed before it counts. Never turn this off.
- **Secure email change** is off, so only the new address confirms a change and the old one gets "Your email changed". With it on, both addresses get "Confirm your new email" and both links have to be opened.

Under **Authentication › URL Configuration**, the Site URL is `https://app.whyspace.app`. Every link in these emails opens the web app.

The reset email must keep the `{{ .ConfirmationURL }}` link. A code (`{{ .Token }}`) doesn't work with the app's reset page.

## Changing them

The words are in `build.ts`, and the look is shared with the emails Whyspace sends itself, in `../functions/_shared/email.ts`. After a change, write the files again and paste them into the dashboard:

```
deno run --allow-env --allow-write=supabase/templates supabase/templates/build.ts
```

The emails about a workspace (invites, asking to join, being let in, a new owner, a deleted workspace) aren't here. The `workspace` Edge Function sends those.
