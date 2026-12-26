import { z } from "zod"

import type {
  ReplacementAsker,
  ReplacementReason,
  RequestDecider,
  TeamKind,
} from "@/db/supervisor-lists"
import { requiredText } from "@/lib/account-details"
import { isUniversityEmail } from "@/lib/email-address"
import { supervisorInvite } from "@/lib/invitation-fields"
import {
  emailField,
  ON_STAFF_MESSAGE,
  supervisorName,
} from "@/lib/supervisor-fields"
import { SILENT_AFTER_WORKING_DAYS } from "@/lib/working-days"

export type { ReplacementAsker }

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

// The same as a team picks from: silence first, as that is what it is reminded of.
export const teamReasons = ["no_answer", "has_left", "asked_to_stop"] as const

// Why somebody must be chosen again, whom the last one was. As the waiting list,
// Teams and the Team page say it, and the bell.
export type LastChosen = {
  kind: "declined" | "refused" | "unanswered"
  name: string
}

export function lastChosenText({ kind, name }: LastChosen): string {
  switch (kind) {
    case "declined":
      return `${name} declined`
    case "refused":
      return `${name} can no longer supervise`
    case "unanswered":
      return `No answer from ${name}`
  }
}

export const TOO_EARLY = `You can choose this once a phase has waited ${SILENT_AFTER_WORKING_DAYS} working days.`

// The same for the team, whose days also start again after a refusal.
export const TEAM_TOO_EARLY = `You can ask for this once a phase has waited ${SILENT_AFTER_WORKING_DAYS} working days.`

export const NOBODY_CHOSEN = "Choose the new supervisor."

// Picked in the list of people to type somebody who is not on it.
export const SOMEONE_ELSE = "someone_else"

// The person a page showed as the supervisor, or as chosen or lost, by their
// request, and the open replacement if there was one. Another one is never
// replaced unseen.
export type SeenSupervisor = { requestId: string; replacementId?: string }

// What the dialog that replaces a team's supervisor needs, and starts on.
export type ReplaceStart = {
  seen: SeenSupervisor
  listed: { id: string; name: string; email: string }[]
  // Only for a contact of a department.
  staffDomains?: string[]
  // Whether "Does not answer" can be the reason now.
  isSilent: boolean
  // Whether somebody must be chosen again, whatever the reason was.
  isChoosingAgain: boolean
  // What a request that waits fills in.
  asked?: { reason: ReplacementReason; details: string }
  // Who the team thinks could take over, by their id when they are listed.
  suggested?: { listedId?: string; name: string; email: string }
}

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

const BOTH = "Enter both the name and the email."

const typedSuggestion = z.object({ name: z.string(), email: z.string() })

type SuggestionTyped = z.output<typeof typedSuggestion>

function readSuggestion(
  typed: SuggestionTyped,
  refuse: (field: keyof SuggestionTyped, message: string) => void
) {
  const read = (field: keyof SuggestionTyped, schema: z.ZodType<string>) => {
    const { data, error } = schema.safeParse(typed[field])

    if (error) {
      refuse(field, typed[field].trim() ? error.issues[0]!.message : BOTH)
    }

    return data ?? ""
  }

  return {
    name: read("name", supervisorName),
    email: read("email", emailField),
  }
}

// Somebody the team thinks could take over. One of the two alone is refused under
// the one that is missing.
export const suggestFields = typedSuggestion.transform((typed, context) =>
  readSuggestion(typed, (field, message) =>
    context.addIssue({ code: "custom", path: [field], message })
  )
)

export type SuggestForm = z.input<typeof typedSuggestion>

export type Suggestion = NonNullable<z.output<typeof suggestFields>>

const typedAsk = typedSuggestion.extend({
  reason: z.string(),
  details: z.string(),
})

export type AskForm = z.input<typeof typedAsk>

export const askFieldNames = typedAsk.keyof().options

// A team asking for a replacement: why, and perhaps who could take over.
export const askFields = typedAsk.transform((typed, context) => {
  const refuse = (path: PropertyKey, message: string) =>
    context.addIssue({ code: "custom", path: [path], message })

  const why = whyFields.safeParse(typed)

  for (const { path, message } of why.error?.issues ?? []) {
    refuse(path[0]!, message)
  }

  const suggests = typed.name.trim() !== "" || typed.email.trim() !== ""

  return {
    why: why.data,
    suggestion: suggests ? readSuggestion(typed, refuse) : undefined,
  }
})

// A supervisor asking to stop.
export const stopFields = z.object({
  details: z.string().trim().max(500, "Use at most 500 characters."),
})

export type StopForm = z.input<typeof stopFields>

// What the team reads about "Does not answer" while it cannot be the reason.
export const silenceText = (
  longest: { phase: number; days: number } | undefined
) =>
  longest
    ? `P${longest.phase} has waited ${longest.days} of ${SILENT_AFTER_WORKING_DAYS} working days`
    : "No phase is waiting"

// Whom an open replacement waits for, as people on the project read it.
export const waitsForName = (
  waitsFor: RequestDecider,
  teamKind: TeamKind
): string => {
  if (waitsFor === "imhogen") {
    return "IMHOGEN"
  }

  return teamKind === "student_association"
    ? "The association contact"
    : "The department contact"
}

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
