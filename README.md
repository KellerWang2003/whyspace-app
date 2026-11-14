# Whyspace

How might we keep decisions in context as work moves between people and tools, so teams spend less time re-explaining and more time creating together?

Whyspace keeps a team's decisions, and why they were made, beside the tools they already work in.

## Stack

- Electron, with electron-vite
- React and TypeScript
- Supabase (auth, Postgres, storage)

## How we work

- The design lives in Figma. The product lives in this repo. If it isn't in the repo, it doesn't exist.
- Design values come from `tokens.ts`. No raw colors, sizes or radii in components.
- Keys stay in `.env` files, which are never committed.

## Working rhythm

- Main always runs.
- One branch per feature.
- Every merge goes through a pull request with one review. Yes, even with two people.
