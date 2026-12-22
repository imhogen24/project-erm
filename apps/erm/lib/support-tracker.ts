import { z } from "zod"

import type { JsonObject } from "@/db/schema"
import { NO, YES } from "@/lib/routing-traveler"

// D12.3, Post-Delivery Support Tracker: the Project Manager logs each
// problem the client reports in the support window after handover, and
// closes the tracker in its last week.
export const SUPPORT_TRACKER = "D12.3"

export { NO, YES }

export const yesNo = [YES, NO]

export const RESOLVED = "Resolved"

export const PENDING = "Pending"

export const ESCALATED = "Escalated"

export const ticketStatuses = [RESOLVED, PENDING, ESCALATED]

// How long the client is supported after handover, and how many of its
// last days the final audit (D12.4) is due in.
export const WINDOW_DAYS = 30

export const FINAL_DAYS = 7

// The day a date field holds, or "" while it is empty.
export const dayOf = z.iso.date().catch("")

const DAY = 86_400_000

const plus = (date: string, days: number) =>
  new Date(Date.parse(`${date}T00:00:00Z`) + days * DAY)
    .toISOString()
    .slice(0, 10)

// The window's last day, 30 days after it starts, or nothing while the start
// is empty.
export function windowEndOf(start: string): string | undefined {
  return start === "" ? undefined : plus(start, WINDOW_DAYS)
}

// The first day of the window's last 7, from which the final audit is due.
export function finalWeekOf(start: string): string | undefined {
  const end = windowEndOf(start)

  return end === undefined ? undefined : plus(end, -FINAL_DAYS)
}

// 4.0's answer on `today`: Yes from the first of the last 7 days on.
export function inFinalWeek(start: string, today: string): string {
  const from = finalWeekOf(start)

  return from !== undefined && today >= from ? YES : NO
}

// What the sheet works out while it is typed: the end date and 4.0, from
// the start date and today.
export function trackerCells(values: JsonObject): JsonObject {
  const today = new Date().toISOString().slice(0, 10)
  const start = dayOf.parse(values.windowStart)

  return {
    windowEnd: windowEndOf(start) ?? "",
    finalWeek: inFinalWeek(start, today),
  }
}
