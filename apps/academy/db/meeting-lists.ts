// What a planned meeting can be, for the database and the screens.

export const meetingStates = ["planned", "confirmed", "cancelled"] as const

export type MeetingState = (typeof meetingStates)[number]

export const meetingWheres = ["online", "in_person"] as const

export type MeetingWhere = (typeof meetingWheres)[number]
