// What a page is that somebody has open or pinned: a screen of a phase, a set of meeting
// minutes, or a page of the menu.
export const keptKinds = ["screen", "minutes", "page"] as const

export type KeptKind = (typeof keptKinds)[number]
