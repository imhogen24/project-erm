// The lists of the official emails of a project. They import nothing, so a screen may
// read them.
export const emailTemplateKeys = [
  "visit",
  "information",
  "quotation",
  "workshop",
  "results",
  "thanks",
  "blank",
] as const

export type EmailTemplateKey = (typeof emailTemplateKeys)[number]

export const projectEmailStates = [
  "draft",
  "sending",
  "not_sent",
  "sent",
] as const

export type ProjectEmailState = (typeof projectEmailStates)[number]

export const emailPickKinds = [
  "screen",
  "upload",
  "thesis",
  "minutes",
] as const

export type EmailPickKind = (typeof emailPickKinds)[number]
