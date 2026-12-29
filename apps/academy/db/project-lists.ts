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
  "co_supervisor",
  "observer",
  "mentor",
  "client",
] as const

export type InvitationKind = (typeof invitationKinds)[number]

export const invitationStatuses = [
  "pending",
  "accepted",
  "declined",
  "withdrawn",
] as const

export type InvitationStatus = (typeof invitationStatuses)[number]

// Where an opened phase stands. A phase with no stored row is not open yet, or is
// skipped. `skipped` is one that was open when a thesis-only pass of an earlier phase
// left it out; its drafts stay (lib/phase-road.ts).
export const phaseStates = ["open", "in_review", "approved", "skipped"] as const

export type PhaseState = (typeof phaseStates)[number]

// How the review of a phase that was submitted ended. The supervisor decides the
// first two. `put_back` is no decision: the version from before the change was put
// back while it was in review.
export const reviewDecisions = ["approved", "sent_back", "put_back"] as const

export type ReviewDecision = (typeof reviewDecisions)[number]

// The bad results a phase can end with. What each means is in lib/phase-results.ts.
export const phaseResults = [
  "not_feasible",
  "not_enough_evidence",
  "disproved",
  // The team asked for a thesis-only pass with tests that still fail. Never of a gate.
  "tests_failed",
] as const

export type PhaseResult = (typeof phaseResults)[number]

// What a team without enough evidence has used up.
export const usedUpThings = ["time", "budget"] as const

export type UsedUp = (typeof usedUpThings)[number]

// What a screen said that made the result, kept with the approval.
export type ResultFound = {
  found: string
  screen: { toolId: string; name: string }
}

// Where a request to change an approved phase stands. It is open while it is
// requested, and while approved until the phase is approved again, when it is
// applied, or until the version it replaced is put back. The first four are the
// engine's names for one record's request, so both read the same in the audit log.
export const phaseChangeStatuses = [
  "requested",
  "approved",
  "rejected",
  "applied",
  "withdrawn",
  "put_back",
] as const

export type PhaseChangeStatus = (typeof phaseChangeStatuses)[number]

// One check of a phase as it came out, kept with the submission it was worked
// out for. `problem` is what is wrong; without one it passed.
export type CheckResult = {
  id: string
  check: string
  found: string
  needed: string
  screen: { toolId: string; name: string }
  // The other screens of a check that reads more than one. A submission kept from
  // before it could be several has one, as alsoScreen.
  alsoScreens?: { toolId: string; name: string }[]
  alsoScreen?: { toolId: string; name: string }
  problem?: string
  // Said under Passed, such as "75 below the cap".
  note?: string
}

export const testKinds = ["Performance", "Safety"] as const

export type TestKind = (typeof testKinds)[number]

// A test that failed, or was not run, as it is kept with a submission that asks for a
// thesis-only pass.
export type FailedTest = {
  id: string
  name: string
  kind: TestKind
  needed: string
  // Left out for one that was not run.
  found?: string
  screen: { toolId: string; name: string }
  // The team's texts, while they wrote none left out.
  why?: string
  next?: string
}

// The project's limits by their key, null for one that was not set.
export type LimitValues = Record<string, number | null>

// One field of a changed phase that a later phase used, kept with the mark on it.
export type MarkedChange = {
  // The screen it changed on, by its ID, and the field there.
  toolId: string
  field: string
  label: string
  // What it said before and what it says now, as people read it, "" for nothing.
  // Left out for a table, a drawing or a file, which only its label names.
  values?: { was: string; now: string }
  // The screens of the later phase that used it, by their IDs.
  usedIn: string[]
}
