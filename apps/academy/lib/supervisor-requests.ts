import type { ImhogenReason, TeamKind } from "@/db/supervisor-lists"

import { MOVE_AFTER_WORKING_DAYS } from "./working-days"

export const teamKindNames = {
  university_course: "University course",
  student_association: "Student association",
  independent: "Independent team",
} as const satisfies Record<TeamKind, string>

// Why a request is with IMHOGEN, as people read it.
export const imhogenReasonNames = {
  independent_team: "Independent team",
  no_contact: "No contact",
  contact_on_team: "The contact is on the team",
  no_answer: `No answer in ${MOVE_AFTER_WORKING_DAYS} working days`,
} as const satisfies Record<ImhogenReason, string>

// Where the keyboard goes on once a request is decided: another one's Confirm,
// or the Decided box when none is left.
export const DECIDED_ID = "decided"

export const confirmButtonId = (requestId: string) => `confirm-${requestId}`

// The same on Teams: another row's button, or the box when none is left.
export const TEAMS_ID = "teams"

export const replaceButtonId = (projectId: string) => `replace-${projectId}`
