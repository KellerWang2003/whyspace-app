// Whyspace was invite only while it was tested. Since Dec 5 (Keller) anyone can create an account
// and a workspace. Opening them took three switches, and closing them again takes the same three:
// 1. RENDERER_VITE_INVITE_ONLY=true, in .env.local and in the Vercel project. Create your account
//    and New workspace go back to disabled pages that say "Coming soon". Someone with an invite
//    still creates their account from the link in its email (screens/auth.tsx, Join).
// 2. "Allow new users to sign up" turned off in Supabase, under Authentication.
// 3. A new migration that stops people creating a workspace:
//    revoke execute on function public.create_workspace(text, text) from authenticated;
export const INVITE_ONLY = import.meta.env.RENDERER_VITE_INVITE_ONLY === 'true'
