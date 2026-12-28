// What people read when a screen may not be saved or a file not uploaded. The
// server refuses with these, and the screen shows them.
export const refusals = {
  phaseNotOpen: "This phase is not open.",
  phaseSkipped: "This phase was skipped.",
  chapterLeftOut: "This chapter is left out of the thesis.",
  projectClosed: "This project is closed.",
  finalApproval: "This project has its final approval, so it cannot change.",
  noStorage: "Files cannot be uploaded right now.",
  // The shared upload routes' own (packages/engine/src/files/record-routes.ts).
  noRight: "You cannot attach files to this tool",
} as const

// The refusal for a project that is not active, used everywhere a change is
// refused because the project ended.
export const notActiveRefusal = (status?: string) =>
  status === "completed" ? refusals.finalApproval : refusals.projectClosed

export const isUploadRefusal = (message: string) =>
  Object.values<string>(refusals).includes(message)
