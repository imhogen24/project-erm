import { describe, expect, it } from "vitest"
import { z } from "zod"

import {
  changeLastDayFields,
  stopVoucherFields,
  twoYearsAfter,
  voucherFields,
  type VoucherFields,
} from "./voucher-fields"

const today = () => "2027-01-12"

const valid: VoucherFields = {
  groupId: "7d9f3c52-6a0b-4e0e-9a55-0c6f5a1d2b3c",
  teams: "10",
  paymentReference: "BANK-2026-1187",
  paidOn: "2027-01-12",
  lastDay: "2027-08-31",
}

function wrongWith(change: Partial<VoucherFields>) {
  const parsed = voucherFields(today).safeParse({ ...valid, ...change })

  return parsed.success ? undefined : z.flattenError(parsed.error).fieldErrors
}

describe("the fields of a voucher", () => {
  it("are read as they are typed", () => {
    expect(
      voucherFields(today).parse({
        ...valid,
        teams: " 24 ",
        paymentReference: " BANK-1 ",
      })
    ).toEqual({ ...valid, teams: 24, paymentReference: "BANK-1" })
  })

  it.each([
    ["groupId", "", "Choose the department."],
    ["teams", "", "Enter a whole number."],
    ["teams", "10.5", "Enter a whole number."],
    ["teams", "9", "A voucher is for at least 10 teams."],
    ["teams", "-20", "A voucher is for at least 10 teams."],
    ["teams", "501", "A voucher is for at most 500 teams."],
    ["paymentReference", "  ", "Enter the payment reference."],
    ["paymentReference", "a".repeat(101), "Use at most 100 characters."],
    ["paidOn", "", "Pick the day it was paid."],
    ["paidOn", "2027-01-13", "Pick today or an earlier day."],
    ["lastDay", "", "Pick the last day."],
    ["lastDay", "2027-02-30", "Pick the last day."],
    ["lastDay", "2027-01-11", "Pick a day after today."],
    ["lastDay", "2027-01-12", "Pick a day after today."],
    ["lastDay", "2029-01-13", "Pick a day within two years."],
  ] as const)("refuse %s %j: %s", (field, value, message) => {
    expect(wrongWith({ [field]: value })).toEqual({ [field]: [message] })
  })

  it.each([
    { teams: "10" },
    { teams: "500" },
    { paymentReference: "a".repeat(100) },
    { paidOn: "2027-01-12" },
    { lastDay: "2027-01-13" },
    { lastDay: "2029-01-12" },
  ])("take %j", (change) => {
    expect(wrongWith(change)).toBeUndefined()
  })

  it("ask for the day at each check, so a dialog may stay open overnight", () => {
    let day = "2027-01-12"
    const fields = changeLastDayFields(() => day)

    expect(fields.safeParse({ lastDay: "2027-01-13" }).success).toBe(true)
    day = "2027-01-13"
    expect(fields.safeParse({ lastDay: "2027-01-13" }).success).toBe(false)
  })
})

it("counts two years to the same date, and from 29 to 28 February", () => {
  expect(twoYearsAfter("2027-01-12")).toBe("2029-01-12")
  expect(twoYearsAfter("2028-02-29")).toBe("2030-02-28")
})

describe("the reason to stop", () => {
  it.each([
    ["  ", "Write a reason."],
    ["a".repeat(501), "Use at most 500 characters."],
  ])("refuses %j", (reason, message) => {
    expect(
      stopVoucherFields.safeParse({ reason }).error?.issues[0]?.message
    ).toBe(message)
  })

  it("takes 500 characters", () => {
    expect(
      stopVoucherFields.safeParse({ reason: "a".repeat(500) }).success
    ).toBe(true)
  })
})
