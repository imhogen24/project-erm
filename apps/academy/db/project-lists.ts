// The lists behind a project: what the form asks, its calendar and who is
// invited. Screens and the database read the same lists, so this file has no
// database code.

export const academicLevels = [
  "final_year_capstone",
  "course_mini_project",
  "student_competition",
] as const

export type AcademicLevel = (typeof academicLevels)[number]

// What the project makes. With whether research comes first, it picks the route
// (lib/project-routes.ts).
export const projectOutputs = [
  "machine",
  "existing_process",
  "new_line",
  "research",
] as const

export type ProjectOutput = (typeof projectOutputs)[number]

// Open is a draft, proposed or sent back. A replaced one is only history.
export const calendarStatuses = [
  "draft",
  "proposed",
  "sent_back",
  "agreed",
  "replaced",
] as const

export type CalendarStatus = (typeof calendarStatuses)[number]

// As what a person is invited. A person is on a project in one way only.
export const invitationKinds = [
  "student",
  "supervisor",
  "observer",
  "mentor",
] as const

export type InvitationKind = (typeof invitationKinds)[number]

export const invitationStatuses = [
  "pending",
  "accepted",
  "declined",
  "withdrawn",
] as const

export type InvitationStatus = (typeof invitationStatuses)[number]

// Where an opened phase stands. A phase with no stored row is not open yet.
export const phaseStates = ["open", "in_review", "approved"] as const

export type PhaseState = (typeof phaseStates)[number]
