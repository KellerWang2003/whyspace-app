-- Creating a workspace opens to everyone (Keller, Dec 5). Whyspace was invite only
-- while it was tested: workspaces_of_your_own built create_workspace and let nobody
-- signed in call it. This is the one line it said would open it. Creating an account
-- opens beside it, in the app (lib/invite-only.ts) and in Supabase's Authentication
-- settings. Someone not signed in still can't call it.

grant execute on function public.create_workspace(text, text) to authenticated;

comment on function public.create_workspace(text, text) is 'Creates a workspace with you as its owner. Makes your profile first if you just created your account. Returns the workspace.';
