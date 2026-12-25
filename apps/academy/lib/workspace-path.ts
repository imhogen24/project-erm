// A workspace's address. Every page of a workspace goes under it.
export function workspacePath(workspaceId: string): string {
  return `/w/${workspaceId}`
}
