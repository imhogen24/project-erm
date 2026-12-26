import { weekdaysBetween } from "@imhogen/engine/fields/computed-columns"

// How long a supervisor request may wait for a contact, and a phase for its
// supervisor. Change the numbers
// here and nowhere else.

// The contact is reminded once the request has waited each of these.
export const REMIND_AFTER_WORKING_DAYS = [2, 4] as const

// Then it goes to IMHOGEN.
export const MOVE_AFTER_WORKING_DAYS = 5

// A supervisor whose phase has waited this long may be replaced because they do
// not answer.
export const SILENT_AFTER_WORKING_DAYS = 5

// The job that reminds and moves works from this hour, Ghana time (UTC).
const REMINDER_HOUR = 9

const DAY_MS = 24 * 60 * 60 * 1000

const dayOf = (time: Date) => time.toISOString().slice(0, 10)

// The weekdays, Monday to Friday, after the day of `since`, up to and including
// the day of `now`. Days are read in UTC, which is Ghana's time. A public
// holiday counts as a working day, as in the ERM.
export function workingDaysWaited(since: Date, now: Date): number {
  const dayAfter = new Date(since.getTime() + DAY_MS)

  return weekdaysBetween(dayOf(dayAfter), dayOf(now)) ?? 0
}

// The same in words. "Today" is only for the day itself: asked on a Friday and
// read on the Sunday is 0 working days.
export function waitedText(since: Date, now: Date): string {
  if (dayOf(since) === dayOf(now)) {
    return "Today"
  }

  const days = workingDaysWaited(since, now)

  return days === 1 ? "1 working day" : `${days} working days`
}

// How many reminders should have gone after this many working days.
export function remindersDue(days: number): number {
  return REMIND_AFTER_WORKING_DAYS.filter((after) => days >= after).length
}

// Whether it is a working day, Monday to Friday, from 9:00.
export function isReminderTime(now: Date): boolean {
  return ![0, 6].includes(now.getUTCDay()) && now.getUTCHours() >= REMINDER_HOUR
}
