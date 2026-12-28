import { shownDay } from "@imhogen/engine/fields/shown-day"
import { z } from "zod"

import {
  handPayments,
  type HandPayment,
  type RefundState,
} from "@/db/closing-lists"
import { requiredText } from "@/lib/account-details"
import { moneyText } from "@/lib/closing-payment"
import { dayOf } from "@/lib/project-calendar"

// Money of a closing fee that goes back. Everything is in the smallest unit of the
// charge's currency, whole pesewas for GHS, and reads no database.

export type ChargeMoney = {
  counted: number
  tooMuch: number
  // What of `counted` no longer counts, as it was given back.
  countedBack: number
}

export type RefundMoney = {
  id: string
  amount: number
  state: RefundState
  createdAt: Date
}

export const broughtIn = ({
  counted,
  tooMuch,
}: Pick<ChargeMoney, "counted" | "tooMuch">) => counted + tooMuch

// What still counts towards the fee.
export const countsNow = ({
  counted,
  countedBack,
}: Pick<ChargeMoney, "counted" | "countedBack">) => counted - countedBack

// What its refunds give back. One that failed gives nothing.
export const givenBack = (refunds: readonly RefundMoney[]) =>
  refunds.reduce(
    (sum, { amount, state }) => (state === "failed" ? sum : sum + amount),
    0
  )

export const isOnItsWay = (refunds: readonly RefundMoney[]) =>
  refunds.some(({ state }) => state === "on_its_way")

// What of a charge should go back and has no refund that holds. `keeps` is whether the
// money that counts may stay: the fee it paid is settled, or still owed.
export const owedBack = (
  charge: ChargeMoney,
  refunds: readonly RefundMoney[],
  keeps: boolean
) =>
  Math.max(
    broughtIn(charge) - givenBack(refunds) - (keeps ? countsNow(charge) : 0),
    0
  )

// What the button Refund of a charge gives, 0 for no button. Of a settled fee only what
// was paid too much: the rest goes back with the whole fee.
export const mayRefund = (
  charge: ChargeMoney,
  refunds: readonly RefundMoney[],
  isSettled: boolean
) => (isOnItsWay(refunds) ? 0 : owedBack(charge, refunds, isSettled))

// What no longer counts once `amount` more is given back: what was paid too much goes
// first.
export const countedBackAfter = (
  charge: ChargeMoney,
  refunds: readonly RefundMoney[],
  amount: number
) =>
  Math.max(
    charge.countedBack,
    Math.min(givenBack(refunds) + amount - charge.tooMuch, charge.counted)
  )

// The failed refund that can be tried again or paid back by hand: the last one of its
// charge, as a later one gave the same money back, and only while there is room for it.
export function refundToRetry<Refund extends RefundMoney>(
  charge: ChargeMoney,
  refunds: readonly Refund[]
): Refund | undefined {
  const last = refunds
    .toSorted(
      (one, other) =>
        one.createdAt.getTime() - other.createdAt.getTime() ||
        Number(other.state === "failed") - Number(one.state === "failed") ||
        one.id.localeCompare(other.id)
    )
    .at(-1)

  return last?.state === "failed" &&
    givenBack(refunds) + last.amount <= broughtIn(charge)
    ? last
    : undefined
}

export const refundStateNames: Record<RefundState, string> = {
  on_its_way: "On its way",
  refunded: "Refunded",
  failed: "Failed",
  by_hand: "Paid back by hand",
}

export const handPaymentNames: Record<HandPayment, string> = {
  mobile_money: "Mobile Money",
  bank_transfer: "Bank transfer",
  cash: "Cash",
}

export const refundMessages = {
  reason: "Write a reason.",
  already: "This was refunded already.",
  stillOnItsWay: "A refund is still on its way. Try again when it has arrived.",
  notThrough:
    "The refund did not go through. Try again, or pay it back by hand.",
  onlyWhole: "The fee is settled now. Only the whole fee can be refunded.",
  onlyWholePlan:
    "This plan is paid already. Only the whole plan can be refunded.",
  laterFirst: "Refund the later purchase first.",
  planNotPaid: "This plan is not paid yet.",
  notWithMoney: "This fee was not settled with money.",
  notWithVoucher: "This fee was not settled with a voucher.",
  ownProject:
    "You are on this project, so someone else in finance must do this.",
  ownWorkspace:
    "You are a member of this workspace, so someone else in finance must do this.",
  off: "Refunds cannot be sent now. Try again later.",
  how: "Choose how it was paid back.",
  reference: "Enter the reference.",
  paidOn: "Pick the day it was paid back.",
  paidLater: "Pick today or an earlier day.",
} as const

export const refundFields = z.object({
  reason: requiredText(refundMessages.reason, 500),
})

export type RefundFields = z.input<typeof refundFields>

// `today` is asked for each check, so a dialog left open overnight knows the new day.
export const paidBackFields = (today: () => string) =>
  z.object({
    how: z
      .string(refundMessages.how)
      .pipe(z.enum(handPayments, { error: refundMessages.how })),
    reference: requiredText(refundMessages.reference, 100),
    paidOn: z.iso
      .date({ error: refundMessages.paidOn, abort: true })
      .refine((day) => day <= today(), refundMessages.paidLater),
  })

// As it is typed: nothing is chosen at first.
export type PaidBackFields = z.input<ReturnType<typeof paidBackFields>>

export const handPaymentOptions = handPayments.map((value) => ({
  value,
  label: handPaymentNames[value],
}))

export type TeamRefund = RefundMoney & {
  finishedAt: Date | null
  handPaidOn: string | null
}

// What the team reads of a charge that was refunded, a line for each refund. The reason
// and a failed try are IMHOGEN's own.
export function refundLines(
  charge: ChargeMoney & { currency: string },
  refunds: readonly TeamRefund[]
): string[] {
  const failed = refundToRetry(charge, refunds)

  return refunds.flatMap((refund) => {
    const amount = moneyText(refund.amount, charge.currency)

    switch (refund.state) {
      case "refunded":
        return `${amount} refunded ${shownDay(dayOf(refund.finishedAt!))}`
      case "by_hand":
        return `${amount} refunded ${shownDay(refund.handPaidOn!)}`
      case "on_its_way":
        return `${amount} on its way back`
      case "failed":
        return refund.id === failed?.id
          ? `${amount} not back yet. IMHOGEN will refund it.`
          : []
    }
  })
}

// What was paid too much and no refund was started for.
export function tooMuchLeft(
  charge: ChargeMoney,
  refunds: readonly RefundMoney[]
): number {
  const started =
    givenBack(refunds) + (refundToRetry(charge, refunds)?.amount ?? 0)

  return Math.max(charge.tooMuch - started, 0)
}
