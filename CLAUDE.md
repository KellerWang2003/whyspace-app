# CLAUDE.md

When in doubt, ask.

## Project

Whyspace remembers what your team decided and why, so everyone, including their AI tools, stays on the same page. HMW: How might we keep decisions in context as work moves between people and tools, so teams spend less time re-explaining and more time creating together? It serves small product teams where everyone is a member (no leads, no roles).

## Stack

Electron 44.11 with electron-vite 6.0, React 19.3, TypeScript 5.9, Vite 8.3, plain CSS, and Supabase (Auth, Postgres, Storage, Edge Functions) through supabase-js 2.119. Ask before substituting anything.

- Screens in `src/renderer/src/screens/`, components in `src/renderer/src/components/` (one per file). Build screens from those components; they're named like the prototype's design system page (`#/design-system`), props too: `<Button variant="outline">`, `<StatusBadge status="inf">`.
- The Components screen (`#/dev`, only in `npm run dev`) shows every component in every state. When you add or change a component, add its states there and check it next to the design system page.
- The Supabase client and every query in `src/renderer/src/lib/` (`supabase.ts`, `data.ts`). Anything only Electron can do goes through `lib/platform.ts`, so screens can run on the web later.
- Styles in `src/renderer/src/styles/`: `theme.ts` turns `tokens.ts` into CSS variables, `components.css` styles the components and `app.css` the screens.
- The database in `supabase/`: migrations, the `join` Edge Function, the seed and the access rule checks.

## Design

Editorial: a paper sheet on a soft gray layer, Geist Serif titles, Instrument Sans text, grays (Forest only on primary actions, checked controls and the ● mark; rose only on deleting and the ▲ mark), round corners, no shadows, Lucide icons at 1.5px. Every value is in `tokens.ts`. The newest design is the prototype in `../whyspace-wireframe` (live at wireframe.whyspace.app). The Figma hi-fi screens are a step behind in places: https://www.figma.com/design/yTmK2BbyS8aArHhbxdrEiP/AI-Studio--Team-8?node-id=8191-522

## Rules

- Match the design. When the prototype and Figma differ, the prototype wins.
- Tokens only: never a raw hex, font size, spacing or radius (1px hairlines and 2px focus rings are the exceptions). A value the design needs that isn't there yet becomes a new token in `tokens.ts`.
- Every screen handles empty, loading and error. `docs/states.md` is the source of truth.
- The database's access rules decide who sees what. Never filter by permission in the app or work around the rules. Showing anything from a project you're not a member of is a bug, not a feature.
- Every decision shows one mark and its word: ● Confirmed, ◉ From precedent, ○ Guess, ○ Open or ▲ Clash. The shape carries the meaning. A clash replaces the mark of the decision that clashes, and only that decision lists what it clashes with.
- Words: decisions, never "calls". A thread is a part of a project, never a chat. Knots, never tasks. Everyone is a member. Copy is short, plain and in full sentences.
- Build only what the task asks for. Not in v1: dark mode, a web or phone version, workshops, health scores. Duet and the overlay come later, so ask first.
- Before you say it's done, `npm run typecheck` and `npm run lint` pass with no errors.

## Don't touch

`.env.local`, the secret key (it lives only in the `join` Edge Function on Supabase; if you ever see it in the app, stop and say so), token names in `tokens.ts`, and migrations that already ran (add a new one instead). No new dependencies without asking. Never push to main, and push or merge only when asked.
