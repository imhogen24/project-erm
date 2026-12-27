// Where a project stands, as its chip says it.
export const projectStateNames = {
  setting_up: "Setting up",
  ready: "Ready",
  completed: "Finished",
  closed: "Closed",
} as const

export type ProjectState = keyof typeof projectStateNames
