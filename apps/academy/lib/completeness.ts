// The rows of the page Completeness check.

export type MissingAnswer = {
  // The screen, such as "P1.6 Master Design Spec", and its address, opened at the answer.
  screen: string
  path: string
  // "-" for a screen nobody has started.
  answer: string
  // Left out for that one, which says its state instead.
  problem?: string
}

export type WorthALook = {
  // The screen, or the minutes of a task by the title people gave them.
  where: string
  isMinutes: boolean
  path: string
  what: string
}
