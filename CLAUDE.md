# CLAUDE.md

When in doubt, ask.

## Project

Whyspace remembers what your team decided and why, so everyone, including their AI tools, stays on the same page. HMW: How might we keep decisions in context as work moves between people and tools, so teams spend less time re-explaining and more time creating together? It serves small product teams. A workspace has one owner and its members, who are in every project. Someone invited to one project has limited access: they see only the projects they were invited to. There are no leads and no other roles.

## Stack

Electron 44.11 with electron-vite 6.0, React 19.3, TypeScript 5.9, Vite 8.3, Tailwind CSS 4 with shadcn/ui (new-york look, on Base UI through `@base-ui/react` 1.9, with cmdk, sonner and Lucide icons), and Supabase (Auth, Postgres, Storage, Edge Functions) through supabase-js 2.119. The same app also runs in the browser, on Vercel at app.whyspace.app. Ask before substituting anything.

The app copies the prototype's code. Paths below are in `src/renderer/src/`.

- `app/`: the prototype's high-fidelity screens and their parts, with the same file names as its `src/app`. `screens/`: pages the prototype draws elsewhere (sign in and join, All projects, Settings) and the two dev pages. `components/ui/`: shadcn's components, on Base UI, styled like the prototype's. `components/app/`: Whyspace's shared components (`<StatusBadge status="inf">`, `<PersonAvatar>`). `components/brand/`: the logo, the painted art and the illustrations. `components/decisions/`: the decision window.
- To build something, start from the prototype's version and keep its names and props. Use a shadcn component before making a new one. The prototype is still on Radix, so its code needs moving to Base UI: `render={<Button />}` instead of `asChild`, `onClick` instead of `onSelect` on dropdown menu items (cmdk's `CommandItem` keeps `onSelect`), an `items` list on every `Select` so it shows labels instead of values, and Base UI's state attributes (`data-open`, `data-popup-open`, `data-checked`, `data-active`, `data-pressed`) instead of `data-state`. A component the app doesn't have yet comes from shadcn's Base UI version (the Vega style), restyled with the theme.
- The Components screen (`#/dev`) is the design system page: the foundations, then every component in every state, like the prototype's `#/design-system`. When you add or change a component, add its states there. The testing page (`#/test`) shows what AI tools logged through the connector. Both only exist in `npm run dev`.
- Data: the Supabase client is in `lib/supabase.ts` and every query in `lib/data.ts`. `lib/workspace.ts` loads everything you can see when the app opens and shapes it for the screens; `change()` saves, then loads again.
- The web app is the same renderer, built for the browser: `npm run dev:web` serves it, `npm run build:web` builds it into `out/web` (`vite.web.config.mts`), and Vercel deploys it to app.whyspace.app (`vercel.json`). Both apps read the same `RENDERER_VITE_` variables: from `.env.local`, or from the Vercel project on the web. Anything only Electron can do goes through `lib/platform.ts`, with what the web app does instead, so every screen works in both.
- Every page has a link: `lib/router.ts` reads the hash, like `#/p/<project>/t/<thread>`.
- Styles: `styles/globals.css` is the theme (Tailwind 4, CSS first). It holds the colors, fonts, type roles (`type-display` down to `type-caption`) and radii. Components style themselves with Tailwind classes.
- Workspaces: Whyspace is invite only for now (`lib/invite-only.ts`). People join by an emailed invite: the `workspace` Edge Function sends it through Resend, and its link opens Join (`screens/auth.tsx`), which lets them in through the `join` Edge Function. Creating an account without an invite and creating a workspace are built and closed: their pages are there, disabled, and say "Coming soon". `workspace_members.limited` marks limited access, and the screens read it as `current.limited` and `PEOPLE[id].limited`.
- The database is in `supabase/`: migrations, the `join` and `workspace` Edge Functions, the seed and the access rule checks. The seed is the pilot workspace, Litterbox Labs (Whiskr and Recall), with mock data on every screen.
- AI tools: `connector/` is the Whyspace connector (MCP), its own Vercel project at mcp.whyspace.app with its own README. Claude or ChatGPT signs in through Supabase's OAuth server, and the member allows it on `/oauth/consent` (`screens/allow-tool.tsx`, web app only). `lib/tools.ts` names the tools Whyspace connects. What a tool logs shows on Today's summary cards (`app/chat-summary.tsx`). An AI tool's token is a member's sign-in with a `client_id` in it, and it only reaches the database's `connector_*` functions. Anything new that takes a token, like an Edge Function, turns a token with a `client_id` away unless the connector itself calls it, as it calls `supabase/functions/tool-connected` for the "can now use your Whyspace" email.

## Design

Editorial: a paper sheet on a soft gray layer, Geist Serif titles, Instrument Sans text, grays (Forest only on primary actions, checked controls and the ● mark; rose only on deleting and the ▲ mark), round corners, no shadows, Lucide icons at 1.5px. Corners are concentric: a corner inside another corner takes the outer radius minus the space between them, starting from the window's own corners (`--window-radius`, with the sheet, tray, card and menu pairs beside it in `globals.css`). Every value is a theme variable in `styles/globals.css`. The newest design is the high-fidelity prototype in `../whyspace-wireframe` (live at wireframe.whyspace.app). The Figma hi-fi screens are a step behind in places: https://www.figma.com/design/yTmK2BbyS8aArHhbxdrEiP/AI-Studio--Team-8?node-id=8191-522

## Rules

- Match the design. When the prototype and Figma differ, the prototype wins.
- Theme values only: colors, fonts, type sizes, radii and spacing come from the theme's classes (`bg-paper`, `text-muted-foreground`, `type-title`, `rounded-xl`, `p-4`). Never a raw hex, font size or radius (1px hairlines and 2px focus rings are the exceptions). A value the design needs that isn't there yet becomes a new variable in `globals.css`. Code copied from the prototype keeps its few bracket values, like `rounded-[24px]`, until they get a variable; don't add new ones. Painted art, project colors and AI tools' logos keep their own colors. `src/main/index.ts` paints the window in the layer color before the page loads, so change it together with `--color-layer`.
- Every screen handles empty, loading and error. `docs/states.md` is the source of truth.
- The database's access rules decide who sees what. Never filter by permission in the app or work around the rules. Showing anything from a project you're not in is a bug, not a feature.
- Every decision shows one mark and its word: ● Confirmed, ◉ From precedent, ○ Guess, ○ Open or ▲ Clash. The shape carries the meaning. A clash replaces the mark of the decision that clashes, and only that decision lists what it clashes with.
- Words: decisions, never "calls". A thread is a part of a project, never a chat. Knots, never tasks. People in a workspace are its owner, members, or have limited access. "Create an account", never "sign up". Copy is short, plain and in full sentences. In code a knot is still a task (the `tasks` table, the `Task` type, the `/tasks` link); only the words people see change.
- Build only what the task asks for. Not in v1: dark mode, a phone version, workshops, health scores. Duet shows where the prototype has it (Needs you, Settings › Duet) with the seed's data. Duet's own tab, its AI and the overlay come later, so ask first.
- Before you say it's done, `npm run typecheck` and `npm run lint` pass with no errors, and `npm run build:web` builds, since the web app deploys from it.

## Don't touch

`.env.local`, the secret key (it lives only in the `join` and `workspace` Edge Functions on Supabase; if you ever see it in the app, stop and say so), the theme's variable names in `styles/globals.css`, and migrations that already ran (add a new one instead). No new dependencies without asking. Never push to main, and push or merge only when asked.
