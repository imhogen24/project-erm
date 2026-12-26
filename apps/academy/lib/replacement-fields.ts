import { z } from "zod"

import type { ReplacementReason } from "@/db/supervisor-lists"
import { requiredText } from "@/lib/account-details"
import { isUniversityEmail } from "@/lib/email-address"
import { supervisorInvite } from "@/lib/invitation-fields"
import { ON_STAFF_MESSAGE } from "@/lib/supervisor-fields"
import { SILENT_AFTER_WORKING_DAYS } from "@/lib/working-days"

// Replacing a project's supervisor, as the dialog asks it and the server checks
// it.

export const replacementReasonNames = {
  has_left: "Has left",
  asked_to_stop: "Asked to stop",
  no_answer: "Does not answer",
  cannot_supervise: "Can no longer supervise",
} as const satisfies Record<ReplacementReason, string>

// The ones a person can give.
export const givenReasons = ["has_left", "asked_to_stop", "no_answer"] as const

export const TOO_EARLY = `You can choose this once a phase has waited ${SILENT_AFTER_WORKING_DAYS} working days.`

export const NOBODY_CHOSEN = "Choose the new supervisor."

// Picked in the list of people to type somebody who is not on it.
export const SOMEONE_ELSE = "someone_else"

// The person a page showed as the supervisor, or as chosen or lost, by their
// request, and the open replacement if there was one. Another one is never
// replaced unseen.
export type SeenSupervisor = { requestId: string; replacementId?: string }

export type ReplacementAsks = {
  // Why, and what happened. Not asked when somebody is chosen again.
  reason: boolean
  // The department's email domains, only for a contact of one: they say yes to
  // anyone else being on its staff.
  staffDomains?: readonly string[]
  // Those on the group's list, for whom that is known.
  listedEmails: readonly string[]
}

const typedReplacement = z.object({
  reason: z.string(),
  details: z.string(),
  // The id of someone on the group's list, or SOMEONE_ELSE.
  person: z.string(),
  name: z.string(),
  email: z.string(),
  phone: z.string(),
  title: z.string(),
  isOnStaff: z.boolean(),
})

export type ReplacementForm = z.input<typeof typedReplacement>

export const replacementFieldNames = typedReplacement.keyof().options

const whyFields = z.object({
  reason: z.enum(givenReasons, "Choose a reason."),
  details: requiredText("Say what happened.", 500),
})

// Whether a contact must say that this person is on the department's staff.
export function asksStaff(
  { staffDomains, listedEmails }: ReplacementAsks,
  email: string
): boolean {
  const typed = email.trim().toLowerCase()

  return (
    staffDomains !== undefined &&
    z.email().safeParse(typed).success &&
    !isUniversityEmail(typed, staffDomains) &&
    !listedEmails.includes(typed)
  )
}

export const replacementFields = (asks: ReplacementAsks) =>
  typedReplacement.transform((typed, context) => {
    const refuse = (path: PropertyKey[], message: string) =>
      context.addIssue({ code: "custom", path, message })

    const why = asks.reason ? whyFields.safeParse(typed) : undefined

    const other =
      typed.person === SOMEONE_ELSE
        ? supervisorInvite.safeParse(typed)
        : undefined

    for (const { path, message } of [
      ...(why?.error?.issues ?? []),
      ...(other?.error?.issues ?? []),
    ]) {
      refuse(path, message)
    }

    if (typed.person === "") {
      refuse(["person"], NOBODY_CHOSEN)
    }

    if (other && asksStaff(asks, typed.email) && !typed.isOnStaff) {
      refuse(["isOnStaff"], ON_STAFF_MESSAGE)
    }

    return {
      why: why?.data,
      // Somebody typed in, or else the id of someone on the list.
      typed: other?.data,
      listedId: typed.person,
    }
  })
