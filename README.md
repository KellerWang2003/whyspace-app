# Whyspace

How might we keep decisions in context as work moves between people and tools, so teams spend less time re-explaining and more time creating together?

Whyspace keeps a team's decisions, and why they were made, beside the tools they already work in.

## Stack

- Electron, with electron-vite, and the same app on the web
- React and TypeScript
- Tailwind CSS and shadcn/ui, copied from the prototype
- Supabase (auth, Postgres, storage)

## Run it

1. `npm install`
2. Copy `.env.example` to `.env.local` and fill in the project URL and publishable key from Supabase (Project Settings, API Keys).
3. `npm run dev`

Create an account and a workspace, open the link in the invite email a teammate sent you, or sign in if you already have an account.

In `npm run dev` there are two more pages: `#/dev` shows every component in every state, and `#/test` shows the decisions AI tools logged through the connector. A build leaves both out.

Forgot your password? Sign in has "Forgot?": Supabase emails a link that opens the web app, where you type a new password twice and save it. From the desktop app the link opens in your browser, then you sign in on the desktop with the new password. For that, Supabase's Site URL (Authentication › URL Configuration) is `https://app.whyspace.app`. Supabase only sends a link to its Site URL or its Redirect URLs, so to try it on `npm run dev:web`, add `http://localhost:5173` to the Redirect URLs.

## Web app

The same app runs in the browser at app.whyspace.app.

- `npm run dev:web` serves it on your computer, with the same `.env.local`.
- `npm run build:web` builds it into `out/web`.
- Vercel builds and deploys it from GitHub, using `vercel.json`. Pushes to `main` go to app.whyspace.app, and every other branch gets a preview link. The Vercel project has the same two variables as `.env.local`: `RENDERER_VITE_SUPABASE_URL` and `RENDERER_VITE_SUPABASE_PUBLISHABLE_KEY`.

## Workspaces

Everything lives in a workspace. The pilot's is Litterbox Labs.

- A workspace has one owner. The owner renames it, deletes it, changes people's roles, removes people and can hand it to someone else.
- Members are in every project. They start projects and invite people.
- Someone invited to one project has limited access. They see only the projects they were invited to and the people in them, and can't invite or start projects. Their account menu says "Limited access".
- People join by an emailed invite, from the owner or any member: Invite people, then "Whole workspace" or one project. The email's link lets them straight in, with a name and a password, or with their own password if they already have an account. An invite works for 14 days, and its sender or the owner can send it again or cancel it. There is no link to share.
- The emails go out through Resend, from the `workspace` Edge Function. Its key is the `RESEND_API_KEY` secret on Supabase (Edge Functions › Secrets).

Anyone can create an account and a workspace. Making Whyspace invite only again takes three switches, listed in `src/renderer/src/lib/invite-only.ts`: `RENDERER_VITE_INVITE_ONLY=true` in `.env.local` and in the Vercel project, "Allow new users to sign up" turned off in Supabase (Authentication), and a one-line migration that stops people creating a workspace. Create your account and New workspace then say "Coming soon".

## AI tools

Claude, ChatGPT and Gemini connect to Whyspace through the connector in `connector/`, which runs at mcp.whyspace.app. Its README has the details.

- Settings › Connectors › Connect shows the address to paste into the tool.
- The tool sends you to `app.whyspace.app/oauth/consent`, where you sign in and allow it. For that, Supabase's OAuth server is on (Authentication › OAuth Server), with the Authorization Path `/oauth/consent` and dynamic client registration allowed.
- What the tool logs as you chat is decided the moment it's logged, "Decided by" you. Today lists what came in since you last looked under "From your AI tools", where you can edit or archive any of it.
- A connected tool lists projects, finds and gets decisions, and logs decisions. It can change a decision it logged until someone changes it in Whyspace, and it never deletes. Its token reaches the database's `connector_*` functions and nothing else.
- When a decision it logs goes against one your team made, Whyspace says so while it's logged, and the tool asks you what to do: use theirs, use mine, ask them why, or not a clash. Until you answer, only you see the clash.

## Whyspace's AI

Your Bobbin answers questions with Claude, made by Anthropic, from the decisions and docs you can see. Whyspace also reads every new decision against the ones your team made, and is the one judge of what counts as a clash.

- Ask on the Bobbin page, or with "Ask Bobbin" on a decision. An answer says how sure your Bobbin is and shows the decisions and docs it used.
- Every question goes through one Edge Function, `duet`, which is the only way to Claude. Claude's key is the `ANTHROPIC_API_KEY` secret on Supabase (Edge Functions › Secrets). It never goes in the app, this repo, Vercel or `.env.local`.
- A decision saved in Whyspace is checked in the background, and its clash is recorded at once. A decision an AI tool logs is checked while it's logged, so the tool can ask its person right away. The check reads the whole project, closest first: the decision's own thread, then the decisions linked to it, then the rest.
- Each of the two people sees a clash once: under Needs you on Today, in the overlay, and in the decision window, where it's settled. "Not a clash" closes it for both and counts as a wrong alarm, and the pair isn't raised again until one of the two decisions changes.
- The function reads and writes as the person asking, so the access rules decide what Claude is given. An AI tool's token is turned away, except for the clash check on a decision that tool logged for its person.
- The owner turns AI off for the whole workspace in Settings › General. It's on by default.
- Every call to Claude is logged in `ai_usage` with its model, its prompt's version, its tokens and its cost. Only the workspace's owner can read it.
- The testing page (`#/test` in `npm run dev`) has 29 test questions for Ask your Bobbin: 25 with the sources a right answer cites and how sure it should be, and 4 of small talk, checked for how your Bobbin sounds. It also has 32 test pairs for the clash check, half that should clash and half that shouldn't. The pairs run as a dry run that saves nothing. Run both again when a prompt or a model changes.

## Database

Everything for Supabase lives in `supabase/`:

- `migrations/`: the tables, the access rules, invites and file storage, in the order they were applied. The ones named `app_*` add what every screen needs: project and thread looks, pins and settings, artifacts, meetings, milestones, knot and decision details, the AI chats decisions came from, chats, Bobbin, Today's notices and summaries, saved views, photo, cover and upload stores, word search and connected AI tools. The ones named `connector_*` add the connector's own functions and close everything else to an AI tool's token. `live_chat` turns on Realtime for chat messages and chats, so what's said arrives the moment it's saved; Realtime checks each new or changed row against the access rules, so only a chat's people hear it. `duet_ai_foundation` and `ask_your_duet` add the owner's AI switch, the usage log, and what your Bobbin reads and saves. `whyspace_judges_clashes` adds the clash check: what it reads, every check it ran, the clash held for an AI tool's person until they answer, and who has seen each clash. `not_a_clash_runs_in_private` keeps the part of "Not a clash" that runs with its owner's rights in the private schema, which the API doesn't serve. `logged_means_decided` makes a decision decided the moment it's logged, keeps every version of what it says, and lets anyone in its project edit, archive and restore it.
- `functions/join/`: the Edge Function that checks and accepts the code in an invite email, and makes the account for someone new. It holds the secret key, and it runs on Supabase's servers, not in the app.
- `functions/workspace/`: the Edge Function that sends invites, hands a workspace to a new owner and deletes one, with the emails that go with each. It holds the secret key too, and sends through Resend with the `RESEND_API_KEY` secret.
- `functions/tool-connected/`: the Edge Function that emails you the first time a tool you connected talks to Whyspace. It holds no secret key: it checks the tool's token through the database, the way the connector does, so it is deployed with JWT verification off. It sends through Resend with the `RESEND_API_KEY` secret.
- `functions/duet/`: the Edge Function that is Whyspace's own AI. A job is a folder in it with its prompt: `ask` is Ask your Bobbin and `clash` is the clash check. It holds Claude's key as the `ANTHROPIC_API_KEY` secret. It checks the sign-in itself and works as the person asking, so it is deployed with JWT verification off, and it uses the secret key only to ask the database for a proof (`duet_proof`) that what it saves comes from it: the steps that save Bobbin's work turn away a call without one.
- `functions/clash-emails/`: the Edge Function that emails the person whose decision a clash goes against, ten minutes later, if they still haven't seen it in Whyspace. Built and kept off: nothing is owed until `private.email_switches.clashes` is turned on, so deploy it first. People's own apps ask it once one is due. It checks the sign-in itself (JWT verification off), turns an AI tool's token away, reads what's due with the secret key, and sends through Resend with the `RESEND_API_KEY` secret.
- `functions/_shared/`: what the Edge Functions share to send email, answer requests and call Claude. `claude.ts` is the only file that calls Claude.
- `seed.sql`: Litterbox Labs, with the Whiskr and Recall projects. Part 1 is four weeks of decisions and knots. Part 2 fills every other screen with mock data. Running it again skips what's already in.
- `tests/access_rules_check.sql` and `tests/access_rules_check_app.sql`: check the access rules as different people. Paste each into the SQL editor, the first one first. They undo everything they change.
- `tests/access_rules_check_connector.sql`: checks what an AI tool's token can and can't reach, the same way.
- `tests/workspaces_check.sql`: checks workspaces the same way: who gets in with an invite, what a member and someone with limited access each see, and what only the owner can do.
- `tests/duet_ai_check.sql`: checks Whyspace's AI the same way: who flips the AI switch and reads the usage log, what a Bobbin reads for the owner, someone with limited access and an outsider, what an answer saves, and that an AI tool's token reaches none of it.
- `tests/ai_credits_check.sql`: checks AI credits the same way: each plan's credits and extra credits for a month, the room left at 90%, 100% and a quarter over, that only this month counts, that nobody changes the plan or gives credits from the app, and who reads the credits and who used them.
- `tests/logged_means_decided_check.sql`: checks decisions the same way: that nothing is a guess, who can edit, archive and restore a decision, the versions each change makes, that two people editing at once can't save over each other, and what an AI tool can still change.
- `tests/whyspace_judges_clashes_check.sql`: checks clashes the same way: what a check reads and in what order, what it records, who sees a held clash, each of the four answers, that "Not a clash" sticks until a decision changes, that an AI tool's token only checks a decision it logged, and that no function the API serves runs with its owner's rights.

The access rules: people see and add things in the projects they're in, nobody outside a project sees anything in it, and anyone in a project can edit, archive and restore its decisions, with every change kept in their History. A member of a workspace is in every one of its projects. Someone with limited access is only in the projects they were invited to. Your settings, your AI chats, your Bobbin and your notices are yours alone, and chats belong to the people in them. You chat with anyone you can see in a workspace, whatever projects they're in: everyone in it for a member, and with limited access the members, the people in your projects and the people in your chats. The why can come later: a decision can be logged without it.

The app only ever has the publishable key. The secret key never goes in this repo or in `.env.local`.

## How we work

- The design lives in Figma. The product lives in this repo. If it isn't in the repo, it doesn't exist.
- Design values are theme variables in `src/renderer/src/styles/globals.css`. No raw colors, sizes or radii in components.
- Keys stay in `.env` files, which are never committed.

## Working rhythm

- Main always runs.
- One branch per feature.
- Every merge goes through a pull request with one review. Yes, even with two people.
