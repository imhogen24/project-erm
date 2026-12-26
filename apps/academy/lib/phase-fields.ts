import { z } from "zod"

import { requiredText } from "@/lib/account-details"

const COMMENT_LENGTH = 500

const CHANGES_LENGTH = 2000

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
