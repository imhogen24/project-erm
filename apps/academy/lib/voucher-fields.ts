import { shownDay } from "@imhogen/engine/fields/shown-day"
import { z } from "zod"

import { requiredText } from "@/lib/account-details"
import { LEAST_DEPARTMENT_TEAMS } from "@/lib/closing-fee"
import { MOST_VOUCHER_TEAMS } from "@/lib/vouchers"

// What finance staff fill in about a voucher. The dialogs check it in the browser, and
// the server checks it again. A day is text such as 2027-08-31, and `today` is asked
// for each check, so a dialog left open overnight knows the new day.

export const voucherMessages = {
  department: "Choose the department.",
  teams: "Enter a whole number.",
  tooFewTeams: `A voucher is for at least ${LEAST_DEPARTMENT_TEAMS} teams.`,
  tooManyTeams: `A voucher is for at most ${MOST_VOUCHER_TEAMS} teams.`,
  reference: "Enter the payment reference.",
  paidOn: "Pick the day it was paid.",
  paidLater: "Pick today or an earlier day.",
  lastDay: "Pick the last day.",
  lastDayPassed: "Pick a day after today.",
  lastDayTooFar: "Pick a day within two years.",
  reason: "Write a reason.",
  code: "Type the voucher code.",
  // The same for no such code, another department's and a stopped one, so nobody learns
  // whether a code exists.
  doesNotWork:
    "This code does not work for this project. Check it with your department contact.",
  usedUp: "All teams of this voucher are used. Ask your department contact.",
  partPaid: "Part of the fee is paid already. Pay what is left.",
}

export const ranOutText = (lastDay: string) =>
  `This voucher ran out on ${shownDay(lastDay)}.`

type Today = () => string

// The same date two years on, and 28 February for the 29th.
export function twoYearsAfter(day: string): string {
  const year = Number(day.slice(0, 4)) + 2
  const date = day.slice(4)

  return `${year}${date === "-02-29" ? "-02-28" : date}`
}

const lastDayField = (today: Today) =>
  z.iso
    .date({ error: voucherMessages.lastDay, abort: true })
    .refine((day) => day > today(), voucherMessages.lastDayPassed)
    .refine(
      (day) => day <= twoYearsAfter(today()),
      voucherMessages.lastDayTooFar
    )

export const voucherFields = (today: Today) =>
  z.object({
    groupId: z.uuid(voucherMessages.department),
    // As it is typed.
    teams: z
      .string(voucherMessages.teams)
      .trim()
      .regex(/^-?\d+$/, voucherMessages.teams)
      .transform(Number)
      .pipe(
        z
          .number()
          .min(LEAST_DEPARTMENT_TEAMS, voucherMessages.tooFewTeams)
          .max(MOST_VOUCHER_TEAMS, voucherMessages.tooManyTeams)
      ),
    paymentReference: requiredText(voucherMessages.reference, 100),
    paidOn: z.iso
      .date({ error: voucherMessages.paidOn, abort: true })
      .refine((day) => day <= today(), voucherMessages.paidLater),
    lastDay: lastDayField(today),
  })

export type VoucherFields = z.input<ReturnType<typeof voucherFields>>

export const voucherFieldNames = [
  "groupId",
  "teams",
  "paymentReference",
  "paidOn",
  "lastDay",
] as const satisfies readonly (keyof VoucherFields)[]

export const changeLastDayFields = (today: Today) =>
  z.object({ lastDay: lastDayField(today) })

export type ChangeLastDayFields = z.input<
  ReturnType<typeof changeLastDayFields>
>

export const stopVoucherFields = z.object({
  reason: requiredText(voucherMessages.reason, 500),
})

export type StopVoucherFields = z.input<typeof stopVoucherFields>

export const voucherCodeFields = z.object({
  code: requiredText(voucherMessages.code, 100),
})

export type VoucherCodeFields = z.input<typeof voucherCodeFields>
