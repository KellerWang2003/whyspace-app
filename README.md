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

Join with the invite code a teammate sent you, or sign in if you already have an account.

In `npm run dev` there are two more pages: `#/dev` shows every component in every state, and `#/test` shows the decisions AI tools logged through the connector. A build leaves both out.

Forgot your password? Sign in has "Forgot?": Supabase emails a link that opens the web app, where you type a new password twice and save it. From the desktop app the link opens in your browser, then you sign in on the desktop with the new password. For that, Supabase's Site URL (Authentication › URL Configuration) is `https://app.whyspace.app`. Supabase only sends a link to its Site URL or its Redirect URLs, so to try it on `npm run dev:web`, add `http://localhost:5173` to the Redirect URLs.

## Web app

The same app runs in the browser at app.whyspace.app.

- `npm run dev:web` serves it on your computer, with the same `.env.local`.
- `npm run build:web` builds it into `out/web`.
- Vercel builds and deploys it from GitHub, using `vercel.json`. Pushes to `main` go to app.whyspace.app, and every other branch gets a preview link. The Vercel project has the same two variables as `.env.local`: `RENDERER_VITE_SUPABASE_URL` and `RENDERER_VITE_SUPABASE_PUBLISHABLE_KEY`.

## AI tools

Claude and ChatGPT connect to Whyspace through the connector in `connector/`, which runs at mcp.whyspace.app. Its README has the details.

- Settings › Connectors › Connect shows the address to paste into the tool.
- The tool sends you to `app.whyspace.app/oauth/consent`, where you sign in and allow it. For that, Supabase's OAuth server is on (Authentication › OAuth Server), with the Authorization Path `/oauth/consent` and dynamic client registration allowed.
- What the tool logs as you chat shows on Today under "From your AI tools", one card a chat. A decision reads "Decided by" you until you confirm it there.
- A connected tool lists projects, finds and gets decisions, and logs decisions. It can't confirm or delete. Its token reaches the database's `connector_*` functions and nothing else.

## Database

Everything for Supabase lives in `supabase/`:

- `migrations/`: the tables, the access rules, invites and file storage, in the order they were applied. The ones named `app_*` add what every screen needs: project and thread looks, pins and settings, artifacts, meetings, milestones, knot and decision details, the AI chats decisions came from, chats, Duet, Today's notices and summaries, saved views, photo, cover and upload stores, word search and connected AI tools. The ones named `connector_*` add the connector's own functions and close everything else to an AI tool's token.
- `functions/join/`: the Edge Function that checks and accepts invite codes. It is the only code that holds the secret key, and it runs on Supabase's servers, not in the app.
- `functions/tool-connected/`: the Edge Function that emails you the first time a tool you connected talks to Whyspace. It holds no secret key: it checks the tool's token through the database, the way the connector does, so it is deployed with JWT verification off. It sends through Resend with the `RESEND_API_KEY` secret.
- `functions/_shared/`: what the Edge Functions share to send email and answer requests.
- `seed.sql`: Litterbox Labs, with the Whiskr and Recall projects. Part 1 is four weeks of decisions and knots. Part 2 fills every other screen with mock data. Running it again skips what's already in.
- `tests/access_rules_check.sql` and `tests/access_rules_check_app.sql`: check the access rules as different people. Paste each into the SQL editor, the first one first. They undo everything they change.
- `tests/access_rules_check_connector.sql`: checks what an AI tool's token can and can't reach, the same way.

The access rules: members see and add things in their own projects, nobody outside a project sees anything in it, and only the person who logged a decision can edit or delete it. Your settings, your AI chats, your Duet and your notices are yours alone, and chats belong to the people in them. The why can come later: a decision can be logged or confirmed without it.

The app only ever has the publishable key. The secret key never goes in this repo or in `.env.local`.

## How we work

- The design lives in Figma. The product lives in this repo. If it isn't in the repo, it doesn't exist.
- Design values are theme variables in `src/renderer/src/styles/globals.css`. No raw colors, sizes or radii in components.
- Keys stay in `.env` files, which are never committed.

## Working rhythm

- Main always runs.
- One branch per feature.
- Every merge goes through a pull request with one review. Yes, even with two people.
