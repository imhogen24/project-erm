import { describe, expect, it } from "vitest"

import type { PlanKey } from "@/db/plans"
import {
  closingFeeDecision,
  planAfterRefund,
  planEndNote,
  planNoticeDue,
} from "@/lib/plan-ending"
import { owedBack } from "@/lib/refunds"

const on = (plan: PlanKey, endsOn: string | null = null) => ({ plan, endsOn })

describe("planNoticeDue (table 1)", () => {
  it.each([
    // today, stored plan, expected notice
    ["2027-04-10", on("capstone_pro", "2027-04-25"), undefined], // 15 days left
    ["2027-04-11", on("capstone_pro", "2027-04-25"), "first"], // 14 days left
    ["2027-04-18", on("capstone_pro", "2027-04-25"), "first"], // 7 days left
    ["2027-04-21", on("capstone_pro", "2027-04-25"), "first"], // 4 days left
    ["2027-04-22", on("capstone_pro", "2027-04-25"), "second"], // 3 days left
    ["2027-04-25", on("capstone_pro", "2027-04-25"), "second"], // 0 days left (last day)
    ["2027-04-26", on("capstone_pro", "2027-04-25"), "ended"], // 1 day after
    ["2027-05-02", on("capstone_pro", "2027-04-25"), "ended"], // 7 days after
    ["2027-05-03", on("capstone_pro", "2027-04-25"), undefined], // 8 days after
    ["2027-04-25", on("capstone_pro", null), undefined], // no last day
    ["2027-04-25", on("academy_free", "2027-04-25"), undefined], // Academy Free
    ["2027-04-22", on("studio_ai", "2027-04-25"), "second"],
  ] as const)("on %s with %o -> %s", (today, stored, expected) => {
    expect(planNoticeDue(today, stored)).toBe(expected)
  })
})

describe("planEndNote", () => {
  it("shows from 14 days before and after the last day", () => {
    const stored = on("capstone_pro", "2027-04-25")

    expect(planEndNote("2027-04-10", stored)).toBeUndefined()
    expect(planEndNote("2027-04-11", stored)).toEqual({
      kind: "ending",
      text: "Capstone Pro ends on 25 Apr 2027.",
    })
    expect(planEndNote("2027-04-25", stored)).toEqual({
      kind: "ending",
      text: "Capstone Pro ends on 25 Apr 2027.",
    })
    expect(planEndNote("2027-04-26", stored)).toEqual({
      kind: "ended",
      text: "Capstone Pro ended on 25 Apr 2027. The workspace is on Academy Free.",
    })
    expect(planEndNote("2027-06-01", stored)).toEqual({
      kind: "ended",
      text: "Capstone Pro ended on 25 Apr 2027. The workspace is on Academy Free.",
    })
    expect(planEndNote("2027-04-25", on("capstone_pro", null))).toBeUndefined()
    expect(planEndNote("2027-04-25", on("academy_free", null))).toBeUndefined()
  })
})

describe("closingFeeDecision (table 2)", () => {
  const proEnded = {
    plan: "capstone_pro" as const,
    planEndsOn: "2027-04-25",
    ownLimits: {},
  }

  it.each([
    [
      "clean copy unlocked before",
      {
        unlocked: true,
        workspace: { plan: "academy_free" as const, planEndsOn: null, ownLimits: {} },
        today: "2027-05-03",
        lastPhaseSubmittedOn: null,
      },
      { answer: "settled" },
    ],
    [
      "plan in force includes the fee",
      {
        unlocked: false,
        workspace: proEnded,
        today: "2027-04-25",
        lastPhaseSubmittedOn: null,
      },
      { answer: "nothing_owed", plan: "capstone_pro" },
    ],
    [
      "submitted on last day 25 Apr, decided 3 May",
      {
        unlocked: false,
        workspace: proEnded,
        today: "2027-05-03",
        lastPhaseSubmittedOn: "2027-04-25",
      },
      { answer: "nothing_owed", plan: "capstone_pro" },
    ],
    [
      "submitted 20 Apr, sent back 28 Apr, submitted again 2 May",
      {
        unlocked: false,
        workspace: proEnded,
        today: "2027-05-03",
        lastPhaseSubmittedOn: "2027-05-02",
      },
      { answer: "owed" },
    ],
    [
      "submitted 26 Apr (day after last day), decided 3 May",
      {
        unlocked: false,
        workspace: proEnded,
        today: "2027-05-03",
        lastPhaseSubmittedOn: "2027-04-26",
      },
      { answer: "owed" },
    ],
    [
      "not in review after plan ended",
      {
        unlocked: false,
        workspace: proEnded,
        today: "2027-05-03",
        lastPhaseSubmittedOn: null,
      },
      { answer: "owed" },
    ],
    [
      "Studio AI ended, submitted on last day",
      {
        unlocked: false,
        workspace: {
          plan: "studio_ai" as const,
          planEndsOn: "2027-04-25",
          ownLimits: {},
        },
        today: "2027-05-03",
        lastPhaseSubmittedOn: "2027-04-25",
      },
      { answer: "nothing_owed", plan: "studio_ai" },
    ],
    [
      "refunded plan (workspace back on Academy Free)",
      {
        unlocked: false,
        workspace: { plan: "academy_free" as const, planEndsOn: null, ownLimits: {} },
        today: "2027-05-03",
        lastPhaseSubmittedOn: "2027-04-25",
      },
      { answer: "owed" },
    ],
  ])("%s", (_label, input, expected) => {
    expect(closingFeeDecision(input)).toEqual(expected)
  })
})

describe("planAfterRefund (table 3)", () => {
  it.each([
    [
      "Academy Free -> Capstone Pro until 25 Apr, refunded 1 Mar",
      "2027-03-01",
      on("academy_free", null),
      on("academy_free", null),
    ],
    [
      "Capstone Pro until 25 Apr -> +16w until 15 Aug, refunded 20 Apr",
      "2027-04-20",
      on("capstone_pro", "2027-04-25"),
      on("capstone_pro", "2027-04-25"),
    ],
    [
      "Capstone Pro until 25 Apr -> +16w until 15 Aug, refunded 1 May",
      "2027-05-01",
      on("capstone_pro", "2027-04-25"),
      on("academy_free", null),
    ],
    [
      "Capstone Pro until 25 Apr -> Studio AI until 20 Jun, refunded 10 Mar",
      "2027-03-10",
      on("capstone_pro", "2027-04-25"),
      on("capstone_pro", "2027-04-25"),
    ],
  ])("%s", (_label, day, before, expected) => {
    expect(planAfterRefund(day, before)).toEqual(expected)
  })
})

describe("to refund for a workspace (table 4)", () => {
  it("counts what was paid too much and all money of a cancelled purchase", () => {
    // Overpayment on a settled or open purchase (keeps = true).
    expect(
      owedBack({ counted: 40_000, tooMuch: 10_000, countedBack: 0 }, [], true)
    ).toBe(10_000)

    // Cancelled purchase before it was settled (keeps = false): all counted + tooMuch.
    expect(
      owedBack({ counted: 20_000, tooMuch: 0, countedBack: 0 }, [], false)
    ).toBe(20_000)

    // Money arriving after cancellation (counted = 0, tooMuch = 10_000, keeps = false).
    expect(
      owedBack({ counted: 0, tooMuch: 10_000, countedBack: 0 }, [], false)
    ).toBe(10_000)
  })
})
