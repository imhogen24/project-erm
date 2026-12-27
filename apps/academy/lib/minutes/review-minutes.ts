import type { JsonObject } from "@imhogen/engine/db/schema"
import { z } from "zod"

import type {
  ItemPriority,
  ItemStatus,
  MinutesFormCode,
  MinutesItemKind,
  MinutesState,
  SetSignOff,
} from "@/db/minutes-lists"
import type { ServiceTrack } from "@/db/schema"
import type { Workbook } from "@/db/workbook-list"
import { requiredText } from "@/lib/account-details"
import { tableOf } from "@/lib/gate"
import { routes } from "@/lib/project-routes"

import { formNames } from "./form-names"
import { textIn } from "./rows"
import { PENDING, SIGNED_TABLE } from "./sign-off"

const REASON_LENGTH = 500

const NAMED = 5

export const reviewMinutesSettingFields = z.object({
  reason: requiredText("Say why, so the teams know.", REASON_LENGTH),
})

export type ReviewMinutesSettingFields = z.input<
  typeof reviewMinutesSettingFields
>

export type ReviewFormCode = "MIN_TECH_REVIEW" | "MIN_SUPERVISOR_DEFENSE"

// The last phase of a route needs a defense; every other phase needs a technical review.
export function neededReviewForm(
  track: ServiceTrack,
  workbook: Workbook
): ReviewFormCode {
  return routes[track].phases.at(-1)?.workbook === workbook
    ? "MIN_SUPERVISOR_DEFENSE"
    : "MIN_TECH_REVIEW"
}

export type FinishedReviewTask = {
  id: string
  kind: MinutesItemKind
  priority: ItemPriority | null
  status: ItemStatus | null
  place: number
}

export type FinishedReviewMinutes = {
  id: string
  form: MinutesFormCode
  state: MinutesState
  title: string
  date: string | null
  finalizedAt: Date | null
  answers: JsonObject
  signOffs: Record<string, SetSignOff>
  items: readonly FinishedReviewTask[]
}

export type FoundReviewMinutes = {
  id: string
  title: string
  date: string | null
}

export type ReviewMinutesCheck = {
  needed: ReviewFormCode
  neededName: string
  found?: FoundReviewMinutes
  isReady: boolean
  problems: string[]
}

// "REV-02", "REV-01 and REV-02", or five of them "and 3 more".
function named(ids: readonly string[]) {
  const more = ids.length - NAMED

  return more > 0
    ? `${ids.slice(0, NAMED).join(", ")} and ${more} more`
    : [ids.slice(0, -1).join(", "), ids.at(-1)].filter(Boolean).join(" and ")
}

// Newest first, by the date of the meeting and then by when they were finalized.
function byNewestFirst(
  one: FinishedReviewMinutes,
  other: FinishedReviewMinutes
): number {
  const oneDate = one.date ?? ""
  const otherDate = other.date ?? ""

  if (oneDate !== otherDate) {
    return oneDate < otherDate ? 1 : -1
  }

  const oneTime = one.finalizedAt?.getTime() ?? 0
  const otherTime = other.finalizedAt?.getTime() ?? 0

  if (oneTime !== otherTime) {
    return otherTime - oneTime
  }

  return one.id < other.id ? 1 : one.id > other.id ? -1 : 0
}

// Whether a phase has finished minutes of the needed form that are clear, with no open
// high-priority task in any finished minutes of that form in this phase. Used by both
// the phase page and the server inside the approval.
export function checkReviewMinutes(
  needed: ReviewFormCode,
  minutes: readonly FinishedReviewMinutes[],
  changeApprovedAt?: Date | null
): ReviewMinutesCheck {
  const neededName = formNames[needed]

  const matching = minutes.filter(
    (each) =>
      each.state !== "draft" &&
      each.finalizedAt !== null &&
      each.form === needed
  )

  if (matching.length === 0) {
    return {
      needed,
      neededName,
      isReady: false,
      problems: [
        needed === "MIN_SUPERVISOR_DEFENSE"
          ? "Finish the minutes of the defense first."
          : "Finish the minutes of this review first.",
      ],
    }
  }

  const counting = changeApprovedAt
    ? matching.filter(
        (each) => each.finalizedAt!.getTime() > changeApprovedAt.getTime()
      )
    : matching

  if (counting.length === 0) {
    return {
      needed,
      neededName,
      isReady: false,
      problems: ["Finish minutes of the review of this change first."],
    }
  }

  const ordered = [...counting].toSorted(byNewestFirst)
  const newest = ordered[0]!

  const found: FoundReviewMinutes = {
    id: newest.id,
    title: newest.title,
    date: newest.date,
  }

  const problems: string[] = []

  if (needed === "MIN_TECH_REVIEW") {
    const blocked = tableOf(newest.answers, "items")
      .filter((row) => textIn(row, "gateStatus") === "Blocked")
      .map((row) => textIn(row, "id"))
      .filter(Boolean)

    if (blocked.length > 0) {
      problems.push(
        `${named(blocked)} ${blocked.length === 1 ? "is" : "are"} still blocked. Finish minutes of a new review.`
      )
    }
  } else {
    const unsettled = tableOf(newest.answers, SIGNED_TABLE)
      .filter((row) => {
        const id = textIn(row, "id")
        const revision = textIn(row, "revision")
        const signOff = newest.signOffs[id]?.value ?? PENDING

        return revision === "Yes" || signOff !== "Approved"
      })
      .map((row) => textIn(row, "id"))
      .filter(Boolean)

    if (unsettled.length > 0) {
      problems.push(
        `${named(unsettled)} still ${unsettled.length === 1 ? "needs" : "need"} a revision or your sign-off.`
      )
    }
  }

  // Open high-priority tasks in any finished minutes of this form in the phase, older
  // ones too.
  const allOrdered = [...matching].toSorted(byNewestFirst)

  const openHigh = allOrdered.flatMap((each) =>
    [...each.items]
      .filter(
        (item) =>
          item.kind === "task" &&
          item.priority === "High" &&
          item.status !== "Resolved"
      )
      .toSorted((one, other) => one.place - other.place)
      .map((item) => `${item.id} of ${each.title}`)
  )

  if (openHigh.length > 0) {
    problems.push(
      `${named(openHigh)} ${openHigh.length === 1 ? "has high priority and is" : "have high priority and are"} still open.`
    )
  }

  return {
    needed,
    neededName,
    found,
    isReady: problems.length === 0,
    problems,
  }
}
