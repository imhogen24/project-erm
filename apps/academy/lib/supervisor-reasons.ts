import type { ImhogenReason } from "@/db/supervisor-lists"

import { MOVE_AFTER_WORKING_DAYS } from "./working-days"

// Why a request is with IMHOGEN, as people read it.
export const imhogenReasonNames = {
  independent_team: "Independent team",
  no_contact: "No contact",
  contact_on_team: "The contact is on the team",
  no_answer: `No answer in ${MOVE_AFTER_WORKING_DAYS} working days`,
} as const satisfies Record<ImhogenReason, string>
