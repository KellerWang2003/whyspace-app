import { MY_PROJECTS, type Project } from '@/lib/workspace'

// The project the specimens show: Whiskr in the pilot workspace, else your first project.
export const pilotProject = (): Project | undefined =>
  MY_PROJECTS.find((p) => p.name === 'Whiskr') ?? MY_PROJECTS[0]
