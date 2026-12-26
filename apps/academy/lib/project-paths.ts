import { workspacePath } from "@/lib/workspace-path"

// The addresses of a project's pages. They are not under a workspace, because a
// supervisor and an observer are not in the team's.
export const PROJECTS_PATH = "/projects"

export const INVITATIONS_PATH = "/invitations"

export const projectPath = (projectId: string) =>
  `${PROJECTS_PATH}/${projectId}`

export const formPath = (projectId: string) => `${projectPath(projectId)}/form`

export const teamPath = (projectId: string) => `${projectPath(projectId)}/team`

export const calendarPath = (projectId: string) =>
  `${projectPath(projectId)}/calendar`

// A screen of one of its phases.
export const toolPath = (projectId: string, toolId: string) =>
  `${projectPath(projectId)}/tools/${toolId}`

export const newProjectPath = (workspaceId: string) =>
  `${workspacePath(workspaceId)}/projects/new`
