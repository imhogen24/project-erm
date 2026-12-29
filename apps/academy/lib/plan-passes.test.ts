import { describe, expect, it } from "vitest"

import { planPurchases } from "@/db/closing-lists"
import type { PlanKey } from "@/db/plans"
import { pesewasText } from "@/lib/closing-payment"
import { sharesOf } from "@/lib/closing-shares"
import { asksPlan } from "@/lib/account-details"
import { paidPlanFrom, planChoice } from "@/lib/plan-page"
import {
  isForSale,
  lastDayOf,
  offerOf,
  passName,
  passOf,
  planOn,
  priceOfPass,
  pricesText,
  purchaseOf,
} from "@/lib/plan-passes"
import { plansOnSale, type PaidPlan } from "@/lib/plan-prices"

const on = (plan: PlanKey, endsOn: string | null = null) => ({ plan, endsOn })

describe("the prices", () => {
  it.each([
    ["capstone_pro_16", "Capstone Pro, 16 weeks", 40_000],
    ["capstone_pro_32", "Capstone Pro, 32 weeks", 70_000],
    ["studio_ai_16", "Studio AI, 16 weeks", 80_000],
    ["studio_ai_32", "Studio AI, 32 weeks", 140_000],
  ] as const)("of %s", (bought, name, pesewas) => {
    expect(passName(passOf(bought))).toBe(name)
    expect(priceOfPass(passOf(bought))).toBe(pesewas)
    expect(purchaseOf(passOf(bought))).toBe(bought)
  })

  it("are known for everything a workspace can buy, in words too", () => {
    expect(planPurchases).toHaveLength(4)
    expect(pricesText("capstone_pro")).toBe(
      "GHS\u00a0400 for 16 weeks, GHS\u00a0700 for 32 weeks"
    )
    expect(pricesText("studio_ai")).toBe(
      "GHS\u00a0800 for 16 weeks, GHS\u00a01,400 for 32 weeks"
    )
  })
})

describe("whether a plan can be bought", () => {
  const onSale = { capstone_pro: true, studio_ai: false }

  it.each([
    // Takes payments, live, plan, sold.
    [true, true, "capstone_pro", true],
    [true, true, "studio_ai", false],
    [true, false, "studio_ai", true],
    [false, true, "capstone_pro", false],
    [false, false, "capstone_pro", false],
  ] as const)(
    "takes payments %s, live %s, %s: %s",
    (takesPayments, isLive, plan, sold) => {
      expect(isForSale(plan, { takesPayments, isLive, onSale })).toBe(sold)
    }
  )

  it("starts with no plan on sale", () => {
    expect(plansOnSale).toEqual({ capstone_pro: false, studio_ai: false })
  })
})

describe("what may be bought now", () => {
  it.each([
    [on("academy_free"), "buy", "buy"],
    [on("capstone_pro", "2027-04-25"), "add_weeks", "buy"],
    [on("studio_ai", "2027-04-25"), undefined, "add_weeks"],
    [on("capstone_pro"), undefined, undefined],
    [on("studio_ai"), undefined, undefined],
  ])("on %o", (now, capstone, studio) => {
    expect(offerOf(now, "capstone_pro")).toBe(capstone)
    expect(offerOf(now, "studio_ai")).toBe(studio)
  })

  it("follows a plan through its last day, and is as on Academy Free after it", () => {
    const stored = on("studio_ai", "2027-04-25")

    expect(planOn("2027-04-25", stored)).toEqual(stored)
    expect(planOn("2027-04-26", stored)).toEqual(on("academy_free"))
    expect(offerOf(planOn("2027-04-26", stored), "capstone_pro")).toBe("buy")
  })
})

describe("the last day", () => {
  it.each<[PaidPlan, 16 | 32, string, ReturnType<typeof on>, string]>([
    ["capstone_pro", 16, "2027-01-04", on("academy_free"), "2027-04-25"],
    ["capstone_pro", 32, "2027-01-04", on("academy_free"), "2027-08-15"],
    [
      "capstone_pro",
      16,
      "2027-04-10",
      on("capstone_pro", "2027-04-25"),
      "2027-08-15",
    ],
    [
      "capstone_pro",
      16,
      "2027-04-26",
      on("capstone_pro", "2027-04-25"),
      "2027-08-15",
    ],
    [
      "studio_ai",
      16,
      "2027-03-01",
      on("capstone_pro", "2027-04-25"),
      "2027-06-20",
    ],
  ])(
    "of %s for %i weeks settled on %s, on %o",
    (plan, weeks, day, stored, last) => {
      expect(
        lastDayOf({ plan, weeks }, { day, now: planOn(day, stored) })
      ).toBe(last)
    }
  )
})

describe("the shares of a price", () => {
  const shares = (students: number, paid: Record<string, number> = {}) =>
    sharesOf({
      amount: priceOfPass(passOf("capstone_pro_16")),
      team: Array.from({ length: students }, (_, place) => `${place + 1}`),
      counted: new Map(Object.entries(paid)),
    }).rows.flatMap(({ share }) => (share > 0 ? [pesewasText(share)] : []))

  it.each([
    [4, {}, ["GHS 100", "GHS 100", "GHS 100", "GHS 100"]],
    [3, {}, ["GHS 133.34", "GHS 133.33", "GHS 133.33"]],
    [4, { 1: 10_000, 2: 10_000 }, ["GHS 100", "GHS 100"]],
    [5, { 1: 10_000, 2: 10_000 }, ["GHS 66.67", "GHS 66.67", "GHS 66.66"]],
  ])("between %i students who paid %o", (students, paid, expected) => {
    expect(shares(students, paid)).toEqual(expected)
  })
})

describe("the form", () => {
  it("asks for each answer, and takes no price", () => {
    const messages = (input: Record<string, string>) =>
      planChoice.safeParse(input).error?.issues.map(({ message }) => message)

    expect(messages({})).toEqual(["Choose one.", "Choose one."])
    expect(messages({ weeks: "8", how: "one" })).toEqual(["Choose one."])
    expect(planChoice.parse({ weeks: "16", how: "one", amount: 1 })).toEqual({
      weeks: "16",
      how: "one",
    })
  })

  it("knows the two paid plans of an address", () => {
    expect(paidPlanFrom("capstone_pro")).toBe("capstone_pro")

    for (const other of ["academy_free", "x", undefined, ["studio_ai"]]) {
      expect(paidPlanFrom(other)).toBeUndefined()
    }
  })

  it("is offered at sign-up to a student who gets a workspace", () => {
    const setUp = {
      isContact: false,
      isDepartmentContact: false,
      isInvited: false,
    }

    expect(asksPlan(setUp, "student")).toBe(true)
    expect(asksPlan(setUp, "lecturer")).toBe(false)
    expect(asksPlan({ ...setUp, isInvited: true }, "lecturer")).toBe(false)
    expect(asksPlan({ ...setUp, isInvited: true }, "student")).toBe(false)
    expect(asksPlan({ ...setUp, isContact: true }, "student")).toBe(false)
  })
})
