// The lists of the meeting minutes. The code is what is stored, so one is never
// renamed.

export const minutesForms = [
  "MIN_DISCOVERY",
  "MIN_KICKOFF",
  "MIN_TEAM_SYNC",
  "MIN_TECH_REVIEW",
  "MIN_SUPERVISOR_DEFENSE",
  "MIN_BLANK_PAD",
] as const

export type MinutesFormCode = (typeof minutesForms)[number]

export const minutesStates = ["draft", "finalized", "approved"] as const

export type MinutesState = (typeof minutesStates)[number]

export const attendances = ["Present", "Absent", "Excused"] as const

export type Attendance = (typeof attendances)[number]

// What the three tables every form has hold.
export const minutesItemKinds = ["task", "parked", "decision"] as const

export type MinutesItemKind = (typeof minutesItemKinds)[number]

export const itemPriorities = ["High", "Medium", "Low"] as const

export type ItemPriority = (typeof itemPriorities)[number]

export const itemStatuses = ["Open", "In progress", "Resolved"] as const

export type ItemStatus = (typeof itemStatuses)[number]

// What the supervisor says of a question of a defense.
export const signOffs = ["Approved", "Revision Req", "Pending"] as const

export type SignOff = (typeof signOffs)[number]

// Kept with who set it and when.
export type SetSignOff = { value: SignOff; by: string; at: string }
