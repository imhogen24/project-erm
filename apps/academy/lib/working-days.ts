import { weekdaysBetween } from "@imhogen/engine/fields/computed-columns"

// How long a supervisor request may wait for a contact. Change the numbers
// here and nowhere else.

// The contact is reminded once the request has waited each of these.
export const REMIND_AFTER_WORKING_DAYS = [2, 4] as const

// Then it goes to IMHOGEN.
export const MOVE_AFTER_WORKING_DAYS = 5

const DAY_MS = 24 * 60 * 60 * 1000

const dayOf = (time: Date) => time.toISOString().slice(0, 10)

// The weekdays, Monday to Friday, after the day of `since`, up to and including
// the day of `now`. Days are read in UTC, which is Ghana's time. A public
// holiday counts as a working day, as in the ERM.
export function workingDaysWaited(since: Date, now: Date): number {
  const dayAfter = new Date(since.getTime() + DAY_MS)

  return weekdaysBetween(dayOf(dayAfter), dayOf(now)) ?? 0
}
