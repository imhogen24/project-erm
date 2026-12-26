import { personName } from "@imhogen/engine/fields/person-name"
import { z } from "zod"

import { phoneField, requiredText } from "@/lib/account-details"
import { NAME_RULES } from "@/lib/auth-page"

const atMost = (max: number) => `Use at most ${max} characters.`

export const emailField = z
  .string("Enter a full email address.")
  .trim()
  .toLowerCase()
  .pipe(z.email("Enter a full email address."))

export const supervisorName = personName({
  ...NAME_RULES,
  tooShort: "Enter the supervisor's full name.",
})

// Who a team asks for. The email comes out in lower case and the phone in its
// stored form, or not at all when it was left empty.
export const supervisorFields = z.object({
  name: supervisorName,
  email: emailField,
  phone: z
    .string()
    .optional()
    .transform((typed) => typed?.trim() || undefined)
    .pipe(phoneField.optional()),
})

export type SupervisorFields = z.input<typeof supervisorFields>

export const supervisorTitle = z
  .string("Enter their title.")
  .trim()
  .min(1, "Enter their title.")
  .max(120, atMost(120))

export const ON_STAFF_MESSAGE =
  "Confirm that this person is on the department's staff."

// What confirming asks of this person (WaitingRequest). What it does not ask
// for is not looked at.
export function confirmFields(asks: { title: boolean; isOnStaff: boolean }) {
  return z.object({
    title: asks.title ? supervisorTitle : z.string(),
    isOnStaff: z
      .boolean()
      .refine((isTicked) => isTicked || !asks.isOnStaff, ON_STAFF_MESSAGE),
  })
}

export type ConfirmFields = z.input<ReturnType<typeof confirmFields>>

// Someone a contact or IMHOGEN's staff put on a group's list.
export const listPersonFields = supervisorFields.extend({
  title: supervisorTitle,
})

export type ListPersonFields = z.input<typeof listPersonFields>

// An account that was set up as a student by mistake, and why it is a
// lecturer's.
export const lecturerFields = z.object({
  email: emailField,
  reason: requiredText("Say why this is a lecturer's account.", 300),
})

export type LecturerFields = z.input<typeof lecturerFields>

const SAY_WHY = "Say why, so the team knows what to do."

export const refusalReason = z
  .string(SAY_WHY)
  .trim()
  .min(1, SAY_WHY)
  .max(500, atMost(500))

export const refuseFields = z.object({ reason: refusalReason })

export type RefuseFields = z.input<typeof refuseFields>
