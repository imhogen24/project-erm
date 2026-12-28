import { shownDay } from "@imhogen/engine/fields/shown-day"

import type { VoucherAction } from "@/db/voucher-lists"
import { closingFees, ghsText, LEAST_DEPARTMENT_TEAMS } from "@/lib/closing-fee"

// A department voucher: what it costs, its state and its code. This file has no
// database code, so screens can read it.

export const VOUCHERS_PATH = "/finance/vouchers"

export const voucherPath = (voucherId: string) =>
  `${VOUCHERS_PATH}/${voucherId}`

// Takes the focus once a voucher is stopped and its buttons are gone.
export const VOUCHER_STATE_ID = "voucher-state"

export const MOST_VOUCHER_TEAMS = 500

const PESEWAS_PER_CEDI = 100

// What a department pays for this many teams, in whole pesewas. Nothing for a number
// no voucher can be for.
export function voucherAmount(teams: number): number | undefined {
  return Number.isInteger(teams) &&
    teams >= LEAST_DEPARTMENT_TEAMS &&
    teams <= MOST_VOUCHER_TEAMS
    ? teams * closingFees.departmentTeam * PESEWAS_PER_CEDI
    : undefined
}

// "GHS 1,500".
export const pesewasText = (pesewas: number) =>
  ghsText(pesewas / PESEWAS_PER_CEDI)

export type VoucherState = "active" | "expired" | "stopped"

export const voucherStateNames = {
  active: "Active",
  expired: "Expired",
  stopped: "Stopped",
} as const satisfies Record<VoucherState, string>

// Whether a voucher can be used on `today`, a day in UTC such as 2027-08-31. Its last
// day counts.
export function voucherState(
  { stoppedAt, lastDay }: { stoppedAt: Date | null; lastDay: string },
  today: string
): VoucherState {
  if (stoppedAt) {
    return "stopped"
  }

  return lastDay < today ? "expired" : "active"
}

// Capital letters and digits without 0, 1, I, L and O, which are read as each other.
export const CODE_CHARACTERS = "ABCDEFGHJKMNPQRSTUVWXYZ23456789"

export const CODE_LENGTH = 12

// "K7QW-4MZT-9RXA".
export const shownCode = (code: string) =>
  code.match(/.{1,4}/g)?.join("-") ?? ""

// A code as somebody typed it, as it is stored: no spaces or hyphens, also the longer
// ones a phone puts in, and in capitals.
export const readCode = (typed: string) =>
  typed.replace(/[\s\u2010-\u2015-]/g, "").toUpperCase()

export type VoucherChange = {
  action: VoucherAction
  oldLastDay: string | null
  newLastDay: string | null
  reason: string | null
}

// A line of history in words.
export function changeText({
  action,
  oldLastDay,
  newLastDay,
  reason,
}: VoucherChange): string {
  switch (action) {
    case "created":
      return "Created"
    case "last_day_changed":
      return `Last day changed from ${shownDay(oldLastDay ?? "")} to ${shownDay(newLastDay ?? "")}`
    case "stopped":
      return `Stopped: ${reason}`
  }
}
