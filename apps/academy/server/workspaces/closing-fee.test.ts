import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import { changeMessages, heldBy } from "@/lib/phase-changes"
import { createWorld, type People } from "@/server/projects/testing"

import { unlockCleanCopy } from "./clean-copy"
import { CLOSING_FEE_CHECK_ON, closingFeeOf } from "./closing-fee"

const world = createWorld()

const { database } = world

let who: People

let projectId: string

beforeEach(async () => {
  who = await world.setUp()
  projectId = await world.start(who.kwaku, who.workspace)
})

afterEach(() => {
  vi.unstubAllEnvs()
})

afterAll(async () => {
  await database.pool.end()
})

const DAY_MS = 24 * 60 * 60 * 1000

const inDays = (days: number) =>
  new Date(Date.now() + days * DAY_MS).toISOString().slice(0, 10)

describe("closingFeeOf", () => {
  it("is switched on, and asks only where payments can be taken", async () => {
    expect(CLOSING_FEE_CHECK_ON).toBe(true)
    expect(await closingFeeOf(database, projectId)).toBe("owed")

    // The live app without a key, with a test key, then with a live one.
    vi.stubEnv("VERCEL_ENV", "production")
    expect(await closingFeeOf(database, projectId)).toBe("not_asked")

    vi.stubEnv("PAYSTACK_SECRET_KEY", "sk_test_abc123")
    expect(await closingFeeOf(database, projectId)).toBe("not_asked")

    vi.stubEnv("PAYSTACK_SECRET_KEY", "sk_live_abc123")
    expect(await closingFeeOf(database, projectId)).toBe("owed")
  })

  it.each([
    ["switch off on Academy Free", { plan: "academy_free" }, false, false, "not_asked"],
    ["clean copy unlocked on Academy Free", { plan: "academy_free" }, true, true, "settled"],
    [
      "clean copy unlocked on expired Capstone Pro",
      { plan: "capstone_pro", planEndsOn: inDays(-1) },
      true,
      true,
      "settled",
    ],
    ["Capstone Pro", { plan: "capstone_pro" }, true, false, "nothing_owed"],
    ["Studio AI", { plan: "studio_ai", planEndsOn: inDays(30) }, true, false, "nothing_owed"],
    [
      "Capstone Pro on its last day",
      { plan: "capstone_pro", planEndsOn: inDays(0) },
      true,
      false,
      "nothing_owed",
    ],
    [
      "Academy Free with its own limit saying no closing fee",
      { plan: "academy_free", ownLimits: { paysClosingFee: false } },
      true,
      false,
      "nothing_owed",
    ],
    ["Academy Free", { plan: "academy_free" }, true, false, "owed"],
    [
      "Capstone Pro that ended yesterday, clean copy not unlocked",
      { plan: "capstone_pro", planEndsOn: inDays(-1) },
      true,
      false,
      "owed",
    ],
  ] as const)(
    "%s -> %s",
    async (_label, workspace, checkOn, unlocked, expected) => {
      await world.setWorkspace(who.workspace, workspace)

      if (unlocked) {
        await database.transaction((transaction) =>
          unlockCleanCopy(transaction, projectId)
        )
      }

      expect(await closingFeeOf(database, projectId, { checkOn })).toBe(
        expected
      )
    }
  )

  it("holds only the approval of the last phase when owed, never submitting", () => {
    const facts = {
      track: "AC-PD" as const,
      phases: [
        { workbook: "02A", state: "approved" },
        { workbook: "02B", state: "approved" },
        { workbook: "02C", state: "approved" },
        { workbook: "02D", state: "approved" },
        { workbook: "02E", state: "approved" },
        { workbook: "02F", state: "approved" },
        { workbook: "02G", state: "in_review" },
      ] as const,
      openChanges: [],
      openMarks: [],
      approvals: [],
      closingFeeOwed: true,
    }

    expect(heldBy(facts, "02G", "approve")).toEqual([
      changeMessages.closingFeeOwed,
    ])
    expect(heldBy(facts, "02G", "submit")).toEqual([])
    expect(heldBy(facts, "02F", "approve")).toEqual([])
    expect(heldBy({ ...facts, closingFeeOwed: false }, "02G", "approve")).toEqual(
      []
    )
  })
})
