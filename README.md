# Whyspace

How might we keep decisions in context as work moves between people and tools, so teams spend less time re-explaining and more time creating together?

Whyspace keeps a team's decisions, and why they were made, beside the tools they already work in.

## Stack

- Electron, with electron-vite
- React and TypeScript
- Supabase (auth, Postgres, storage)

## Run it

1. `npm install`
2. Copy `.env.example` to `.env.local` and fill in the project URL and publishable key from Supabase (Project Settings, API Keys).
3. `npm run dev`

Join with the invite code a teammate sent you, or sign in if you already have an account.

## Database

Everything for Supabase lives in `supabase/`:

- `migrations/`: the tables, the access rules, invites and file storage, in the order they were applied.
- `functions/join/`: the Edge Function that checks and accepts invite codes. It is the only code that holds the secret key, and it runs on Supabase's servers, not in the app.
- `seed.sql`: Litterbox Labs, with the Whiskr and Recall projects and four weeks of decisions.
- `tests/access_rules_check.sql`: checks the access rules as different people. Paste it into the SQL editor. It undoes everything it changes.

The access rules: members see and add things in their own projects, nobody outside a project sees anything in it, and only the person who logged a decision can edit or delete it.

The app only ever has the publishable key. The secret key never goes in this repo or in `.env.local`.

## How we work

- The design lives in Figma. The product lives in this repo. If it isn't in the repo, it doesn't exist.
- Design values come from `tokens.ts`. No raw colors, sizes or radii in components.
- Keys stay in `.env` files, which are never committed.

## Working rhythm

- Main always runs.
- One branch per feature.
- Every merge goes through a pull request with one review. Yes, even with two people.
