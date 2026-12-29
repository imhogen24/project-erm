import { describe, expect, it } from "vitest"

import type { JsonObject } from "@/db/schema"
import { screenAiCheckOf } from "@/lib/ai-checks"
import {
  REQS_AND_CONSTRAINTS,
  RISK_AND_GO_NO_GO,
  SUBSYSTEMS_AND_TRL,
  TRADE_STUDY_AND_SUPPLY,
} from "@/lib/tool-id"
import { criticalRisks, unreadySubsystems } from "@/scripts/db/seed-choice"
import {
  changedScreens,
  noteAt,
  rulesOn,
  savedAs,
  type CellChange,
} from "@/server/ai-check/testing-rules"

import {
  CRITICAL_RISK_OPEN,
  DOES_NOT_SETTLE_GAP,
  kinds04E,
  NOT_ENGINEERED_PLAN,
  NOT_READY_NO_TEST,
  SCORE_FALLS_WITHOUT_REASON,
} from "./ai-check"

const saved = {
  [SUBSYSTEMS_AND_TRL]: savedAs(SUBSYSTEMS_AND_TRL, unreadySubsystems),
  [RISK_AND_GO_NO_GO]: savedAs(RISK_AND_GO_NO_GO, criticalRisks),
}

const subsystem = (id: string, cells: JsonObject): CellChange => [
  SUBSYSTEMS_AND_TRL,
  "subsystems",
  id,
  cells,
]

const risk = (id: string, cells: JsonObject): CellChange => [
  RISK_AND_GO_NO_GO,
  "risks",
  id,
  cells,
]

describe("which screens of 04E have the helper", () => {
  it("has rules for two, and lets no cell be changed", () => {
    expect(screenAiCheckOf(REQS_AND_CONSTRAINTS)).toBeUndefined()
    expect(screenAiCheckOf(TRADE_STUDY_AND_SUPPLY)).toBeUndefined()

    for (const toolId of [SUBSYSTEMS_AND_TRL, RISK_AND_GO_NO_GO]) {
      const { rule } = rulesOn(toolId, saved)

      expect(rule.sentText).toBeTruthy()
      expect(rule.additions).toBeUndefined()
      expect(
        Object.values(rule.tables ?? {}).flatMap(({ editable }) => editable)
      ).toEqual([])
    }

    expect(Object.values(kinds04E).every(({ noteOnly }) => noteOnly)).toBe(true)
  })
})

describe("Not ready, and no test planned", () => {
  const sentences = (change: JsonObject) =>
    rulesOn(
      SUBSYSTEMS_AND_TRL,
      changedScreens(saved, [subsystem("SUB-02", change)])
    ).warnings.map(({ sentence }) => sentence)

  it("is on the path of a part at TRL 4 or less", () => {
    expect(rulesOn(SUBSYSTEMS_AND_TRL, saved).warnings).toEqual([
      {
        kind: NOT_READY_NO_TEST,
        place: {
          type: "rowCell",
          field: "subsystems",
          rowId: "SUB-02",
          column: "path",
        },
        key: "SUB-02",
        sentence: "SUB-02 is at TRL 4, and its path is COTS Verified.",
      },
    ])
    expect(sentences({ current: 1, path: "Sim Only" })).toEqual([
      "SUB-02 is at TRL 1, and its path is Sim Only.",
    ])
  })

  it("goes at TRL 5, with an experiment, or while the row is not complete", () => {
    expect(sentences({ current: 5 })).toEqual([])
    expect(sentences({ path: "P6 Exp Test" })).toEqual([])
    expect(sentences({ name: "" })).toEqual([])
    expect(sentences({ target: 3 })).toEqual([])
  })
})

describe("Critical risk open", () => {
  const sentences = (change: JsonObject) =>
    rulesOn(
      RISK_AND_GO_NO_GO,
      changedScreens(saved, [risk("RSK-01", change)])
    ).warnings.map(({ sentence }) => sentence)

  it("says which of the two reasons it has", () => {
    expect(rulesOn(RISK_AND_GO_NO_GO, saved).warnings).toMatchObject([
      {
        kind: CRITICAL_RISK_OPEN,
        key: "RSK-01",
        sentence: "RSK-01 is a critical risk: its status is Open Critical.",
      },
    ])
    expect(sentences({ status: "Mitigated", postS: 4, postL: 3 })).toEqual([
      "RSK-01 is a critical risk: 12 after the plan.",
    ])
  })

  it("goes once the risk is under 12 and not Open Critical", () => {
    expect(sentences({ status: "Mitigated", postS: 5, postL: 2 })).toEqual([])
  })
})

describe("Not an engineered plan", () => {
  const plan = (row: string, quote: string, ratings: JsonObject = {}) =>
    rulesOn(
      RISK_AND_GO_NO_GO,
      changedScreens(saved, [risk(row, ratings)])
    ).leftOf([
      noteAt(NOT_ENGINEERED_PLAN, ["risks", row, "mitigation"], {
        why: "Watching does not stop the mash from bridging.",
        quote,
      }),
    ])

  it("keeps one from a score of 12, and drops one under it", () => {
    expect(plan("RSK-03", "Operators will watch the hopper")).toMatchObject([
      { rowId: "RSK-03", mode: "note" },
    ])
    expect(plan("RSK-06", "Hold 20% spare tubes locally")).toEqual([])
    expect(
      plan("RSK-03", "Operators will watch the hopper", { initS: 5, initL: 2 })
    ).toEqual([])
    expect(
      plan("RSK-03", "Operators will watch the hopper", { initL: null })
    ).toEqual([])
  })

  // Severity times likelihood is never 11, so the ratings stand for the two sides of 12.
  it("does not take a score of 11 that nobody can enter", () => {
    expect(
      plan("RSK-03", "Operators will watch the hopper", {
        initS: 11,
        initL: 1,
      })
    ).toEqual([])
  })
})

describe("Score falls without a reason", () => {
  const falls = (cells: readonly string[], ratings: JsonObject = {}) =>
    rulesOn(
      RISK_AND_GO_NO_GO,
      changedScreens(saved, [risk("RSK-03", ratings)])
    ).leftOf([
      noteAt(SCORE_FALLS_WITHOUT_REASON, ["risks", "RSK-03", ...cells], {
        why: "Nothing in the plan acts on it.",
        quote: "Operators will watch the hopper",
      }),
    ])

  it("keeps one on a rating that is lower, also with the plan beside it", () => {
    expect(falls(["postS"])).toHaveLength(1)
    expect(falls(["postL"])).toHaveLength(1)
    expect(falls(["postL", "mitigation"])).toMatchObject([
      { held: { postL: "2", mitigation: "Operators will watch the hopper" } },
    ])
  })

  it("drops one on a rating that is not lower, or on another cell", () => {
    expect(falls(["postS"], { postS: 4 })).toEqual([])
    expect(falls(["postL"], { postL: 5 })).toEqual([])
    expect(falls(["postS", "postL"], { postS: 4 })).toEqual([])
    expect(falls(["mitigation"])).toEqual([])
    expect(falls(["status"])).toEqual([])
  })
})

describe("Does not settle the gap", () => {
  it("keeps one on the activity, and never shows a winner of the AI", () => {
    const { leftOf } = rulesOn(SUBSYSTEMS_AND_TRL, saved)

    const gap = (why: string, cells = ["activity"]) =>
      leftOf([
        noteAt(DOES_NOT_SETTLE_GAP, ["gaps", "GAP-F02", ...cells], {
          why,
          quote: "Ask the supplier for a brochure",
        }),
      ])

    expect(gap("A brochure measures nothing.")).toMatchObject([
      { reason: "A brochure measures nothing." },
    ])
    expect(gap("SOL-01 is the winner.")).toMatchObject([
      { reason: kinds04E[DOES_NOT_SETTLE_GAP].fallback },
    ])
    expect(gap("A brochure measures nothing.", ["impact"])).toEqual([])
  })
})

describe("the advice on 04E", () => {
  const advised = (advice: string) =>
    rulesOn(RISK_AND_GO_NO_GO, saved).advised([{ key: "RSK-01", advice }])

  it("keeps what rests on the answers, and refuses the words", () => {
    const good =
      "Say which part keeps wet peel out of the burner, and test it in P6."

    expect(advised(good)).toEqual([["RSK-01", good]])
    expect(advised("Use a better burner.")).toEqual([["RSK-01", null]])
    expect(advised("I recommend a cyclone.")).toEqual([["RSK-01", null]])
  })
})

describe("the practice answer", () => {
  it("notes each plan with the word careful", () => {
    const { rule, sent, leftOf } = rulesOn(
      RISK_AND_GO_NO_GO,
      changedScreens(
        changedScreens(saved, [
          risk("RSK-02", {
            mitigation: "Carefully welded and tested",
          }),
        ]),
        [risk("RSK-03", { mitigation: "We will be careful" })]
      )
    )

    expect(leftOf(rule.practice!(sent))).toMatchObject([
      {
        kind: NOT_ENGINEERED_PLAN,
        rowId: "RSK-03",
        quote: "We will be careful",
      },
    ])
  })
})

describe("what is sent from 04E", () => {
  it("has the columns of the issue with the worked out scores, and no owner or verdict", () => {
    const parts = rulesOn(SUBSYSTEMS_AND_TRL, saved)
    const { tables } = parts.sent.screen

    expect(Object.keys(tables.subsystems![0]!.cells)).toEqual([
      "id",
      "name",
      "function",
      "current",
      "target",
      "supply",
      "path",
    ])
    expect(Object.keys(tables.gaps![0]!.cells)).toEqual([
      "id",
      "linked",
      "uncertainty",
      "impact",
      "activity",
      "status",
    ])
    expect(parts.text).toContain("### SUB-02\n[TRL Gap] 2")
    expect(parts.text).not.toMatch(/owner/i)

    const { sent, text } = rulesOn(RISK_AND_GO_NO_GO, saved)

    expect(Object.keys(sent.screen.tables.risks![0]!.cells)).toEqual([
      "id",
      "area",
      "subsystem",
      "failureMode",
      "initS",
      "initL",
      "mitigation",
      "postS",
      "postL",
      "status",
    ])
    expect(
      sent.otherScreens[SUBSYSTEMS_AND_TRL]!.tables.subsystems![1]!.cells
    ).toEqual({
      id: "SUB-02",
      name: "Downdraft Biomass Gasifier Burner",
      function:
        "Converts dried cassava peel & woodchips into clean producer gas",
    })
    expect(text).toContain("### RSK-01\n[Init Score] 16\n[Resid Score] 6")
    // The verdict and its reasons, which this screen holds too.
    expect(text).not.toMatch(/feasible|CAPEX|owner/i)
  })
})
