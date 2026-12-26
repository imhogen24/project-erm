import { personName } from "@imhogen/engine/fields/person-name"
import { z } from "zod"

import { phoneField } from "@/lib/account-details"
import { NAME_RULES } from "@/lib/auth-page"

const atMost = (max: number) => `Use at most ${max} characters.`

export const emailField = z
  .string("Enter a full email address.")
  .trim()
  .toLowerCase()
  .pipe(z.email("Enter a full email address."))

// Who a team asks for. The email comes out in lower case and the phone in its
// stored form, or not at all when it was left empty.
export const supervisorFields = z.object({
  name: personName({
    ...NAME_RULES,
    tooShort: "Enter the supervisor's full name.",
  }),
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

const SAY_WHY = "Say why, so the team knows what to do."

export const refusalReason = z
  .string(SAY_WHY)
  .trim()
  .min(1, SAY_WHY)
  .max(500, atMost(500))
