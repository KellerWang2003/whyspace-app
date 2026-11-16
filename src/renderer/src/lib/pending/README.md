# Waiting on Keller

shadcn's components are built on five small packages: class-variance-authority, clsx,
tailwind-merge, tw-animate-css and sonner. CLAUDE.md says no new dependencies without
asking, so until Keller answers, these files stand in for them under the same import
names (aliased in `electron.vite.config.ts` and `tsconfig.web.json`). The components
import the real names, so nothing else changes.

Once Keller says yes: `npm install` the five packages, delete this folder and the aliases,
and add `@import "tw-animate-css";` back to `styles/globals.css`.
