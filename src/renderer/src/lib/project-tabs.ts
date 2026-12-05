import { SETTINGS_TABS } from '@/lib/workspace'

// A project's settings pages. AI tools are connected per person (Settings › AI tools), not per project,
// so project settings show each member's tools beside their name instead of a tab of their own.
// GitHub repos are linked per project, so they have one (app/project-github.tsx).
export const PROJECT_TABS = [...SETTINGS_TABS, ['github', 'GitHub']] as const
