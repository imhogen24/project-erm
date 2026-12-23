import { z } from "zod"

import type { JsonObject } from "../db/schema"
import type { ToolDefinition } from "../tools/define-tool"
import { unmetReview } from "./review"
import { ValidationError } from "./validate"
import { InvalidTransitionError } from "./record-errors"

// A select's answer or a text, or nothing when the record holds neither.
export const answer = z.string().catch("")

// What a review decided by a select (`reviewDecides`), such as P2.1's
// Overall Decision, needs before the approver acts: every review answer, and
// the decision that matches the step, Approve on the approving option and
// Send back on any other, with the reason. Returns the reason.
export function assertDecided(
  tool: ToolDefinition,
  payload: JsonObject,
  step: "approve" | "sendBack"
): string {
  const decides = tool.reviewDecides!
  const unanswered = unmetReview(tool.id, payload)

  if (unanswered.length > 0) {
    throw new ValidationError(unanswered)
  }

  const decision = answer.parse(payload[decides.field])
  const label = tool.fields.find((field) => field.key === decides.field)?.label

  if (step === "approve" && decision !== decides.approve) {
    throw new InvalidTransitionError(
      `${label} is ${decision}: send it back, or choose ${decides.approve}`
    )
  }

  if (step === "sendBack" && decision === decides.approve) {
    throw new InvalidTransitionError(
      `${label} is ${decides.approve}: approve it, or choose another decision`
    )
  }

  const said = answer.parse(payload[decides.reason]).trim()

  if (step === "sendBack" && said === "") {
    const named = tool.fields.find((field) => field.key === decides.reason)

    throw new ValidationError([
      {
        field: decides.reason,
        message: `${named?.label ?? "A reason"} is needed to send it back`,
      },
    ])
  }

  return said
}
