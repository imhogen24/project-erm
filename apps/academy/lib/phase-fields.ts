import { z } from "zod"

import { usedUpThings } from "@/db/project-lists"
import { requiredText } from "@/lib/account-details"

const COMMENT_LENGTH = 500

export const CHANGES_LENGTH = 2000

export const AFFECTED_IDS_LENGTH = 200

const REJECTION_LENGTH = 500

const PUT_BACK_LENGTH = 500

const CHECKED_LENGTH = 1000

const THESIS_ONLY_LENGTH = 500

const EXPLANATION_LENGTH = 1000

const SAY_WHAT_RAN_OUT = "Say what has run out."

const PICK_A_SCREEN = "Pick at least one screen."

// What is typed in the dialogs of the phase page, checked in the browser and
// again on the server.

export const signFields = z.object({
  comment: z
    .string()
    .trim()
    .max(COMMENT_LENGTH, `Use at most ${COMMENT_LENGTH} characters.`),
})

export type SignFields = z.input<typeof signFields>

export const sendBackPhaseFields = z.object({
  reason: requiredText("Say what needs changing.", CHANGES_LENGTH),
})

export type SendBackPhaseFields = z.input<typeof sendBackPhaseFields>

export const requestChangeFields = z.object({
  reason: requiredText("Say what needs to change, and why.", CHANGES_LENGTH),
  // The IDs of the screens.
  screens: z.array(z.string(), PICK_A_SCREEN).min(1, PICK_A_SCREEN),
  affectedIds: z
    .string()
    .trim()
    .max(AFFECTED_IDS_LENGTH, `Use at most ${AFFECTED_IDS_LENGTH} characters.`),
})

export type RequestChangeFields = z.input<typeof requestChangeFields>

export const rejectChangeFields = z.object({
  reason: requiredText("Say why, so the team knows.", REJECTION_LENGTH),
})

export type RejectChangeFields = z.input<typeof rejectChangeFields>

export const putBackFields = z.object({
  reason: requiredText("Say why, so the team knows.", PUT_BACK_LENGTH),
})

export type PutBackFields = z.input<typeof putBackFields>

// Opening only the thesis. `asksUsedUp` comes from the phase's result.
export const thesisOnlyFields = ({ asksUsedUp }: { asksUsedUp: boolean }) =>
  z.object({
    usedUp: z
      .array(z.enum(usedUpThings, SAY_WHAT_RAN_OUT), SAY_WHAT_RAN_OUT)
      .min(asksUsedUp ? 1 : 0, SAY_WHAT_RAN_OUT),
    reason: requiredText("Say why, so the team knows.", THESIS_ONLY_LENGTH),
  })

export type ThesisOnlyFields = z.input<ReturnType<typeof thesisOnlyFields>>

// Why a test failed, and what comes of it.
export const explainTestFields = z.object({
  why: requiredText(
    "Say why it failed, or why it was not run.",
    EXPLANATION_LENGTH
  ),
  next: requiredText("Say what should be done next.", EXPLANATION_LENGTH),
})

export type ExplainTestFields = z.input<typeof explainTestFields>

// What the team checked in a phase that used changed data. The dialogs share one form,
// so what is typed is the reason here too.
export const checkedFields = z.object({
  reason: requiredText("Say what you checked.", CHECKED_LENGTH),
})

export const askAgainFields = z.object({
  reason: requiredText("Say what the team should look at.", CHECKED_LENGTH),
})

export type MarkFields = z.input<typeof checkedFields>
