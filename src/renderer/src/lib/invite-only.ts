// Whyspace is invite only for now. Creating an account without an invite and creating a workspace
// are built and closed: their pages are here, disabled, and say "Coming soon". Someone with an
// invite still creates their account from the link in its email (screens/auth.tsx, Join).
//
// Opening both to everyone takes three switches:
// 1. RENDERER_VITE_INVITE_ONLY=false, in .env.local and in the Vercel project. The pages work again.
// 2. "Allow new users to sign up" turned on in Supabase, under Authentication.
// 3. A new migration that lets people create a workspace:
//    grant execute on function public.create_workspace(text, text) to authenticated;
export const INVITE_ONLY = import.meta.env.RENDERER_VITE_INVITE_ONLY !== 'false'
