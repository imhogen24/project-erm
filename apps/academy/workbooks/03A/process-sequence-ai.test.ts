import { describe, expect, it } from "vitest"

import type { JsonObject } from "@/db/schema"
import { tableOf } from "@/lib/gate"
import { longestWaitsOf } from "@/lib/longest-waits"
import { stepsOf } from "@/lib/process-steps"
import { PROCESS_SEQUENCE } from "@/lib/tool-id"
import { sampleSequence } from "@/scripts/db/seed-process"
import {
  changesEverywhere,
  rulesOn,
  savedAs,
  withCells,
} from "@/server/ai-check/testing-rules"

import { LONGEST_WAITS, MOVED_AS_VALUE, NO_WAITING_TIME } from "./process-sequence-ai"

const saved = savedAs(PROCESS_SEQUENCE, sampleSequence)

const step = (id: string, cells: JsonObject, values = saved) =>
  withCells(values, "steps", id, cells)

const on = (values: JsonObject) =>
  rulesOn(PROCESS_SEQUENCE, { [PROCESS_SEQUENCE]: values })

const waitsOf = (values: JsonObject) =>
  longestWaitsOf(stepsOf(values)).map(({ id, wait }) => [id, wait])

describe("P1.3, a step that moves or stores", () => {
  it.each([
    ["STP-08", "Transport"],
    ["STP-12", "Storage"],
  ])("warns about %s, %s, only on VA", (id, stepType) => {
    expect(on(step(id, { valueClass: "VA" })).said(MOVED_AS_VALUE)).toEqual([
      `${id} is ${stepType} and is classed as VA.`,
    ])

    for (const valueClass of ["BNVA", "NVA"]) {
      expect(on(step(id, { valueClass })).said(MOVED_AS_VALUE)).toEqual([])
    }
  })

  it("leaves every other kind of step on VA alone, and an unfinished one", () => {
    for (const stepType of ["Operation", "Inspection", "Decision"]) {
      expect(
        on(step("STP-08", { stepType, valueClass: "VA" })).said(MOVED_AS_VALUE)
      ).toEqual([])
    }

    expect(
      on(step("STP-08", { valueClass: "VA", equipment: "" })).warnings.map(
        ({ key }) => key
      )
    ).toEqual(["waits"])
  })
})

describe("P1.3, a step without a wait", () => {
  it("warns at 0 and not just above it, nor while the wait is empty", () => {
    const said = (wait: JsonObject[string]) =>
      on(step("STP-04", { wait })).said(NO_WAITING_TIME)

    expect(said(0)).toEqual(["STP-04 has a wait of 0 min."])
    expect(said(0.1)).toEqual([])
    expect(said(5)).toEqual([])
    expect(said(null)).toEqual([])
  })
})

describe("P1.3, the longest waits", () => {
  it("names the three of the sheet, the longest first, in one note", () => {
    const { warnings } = on(saved)

    expect(warnings).toEqual([
      {
        kind: LONGEST_WAITS,
        place: { type: "table", field: "steps" },
        key: "waits",
        sentence:
          "The longest waits at steps without value: STP-12 20 min, STP-06 18 min, STP-08 12 min.",
        watchedCells: { "STP-12": "20", "STP-06": "18", "STP-08": "12" },
      },
    ])
  })

  it("keeps equal ones in the order of the process", () => {
    expect(waitsOf(step("STP-02", { wait: 18 }))).toEqual([
      ["STP-12", 20],
      ["STP-02", 18],
      ["STP-06", 18],
    ])
  })

  it("leaves out waits of 0, and steps of another class", () => {
    const few = ["STP-02", "STP-03", "STP-06", "STP-12"].reduce(
      (values, id) => step(id, { wait: 0 }, values),
      saved
    )

    expect(waitsOf(few)).toEqual([["STP-08", 12]])
    expect(waitsOf(step("STP-08", { valueClass: "BNVA" }))[2]).toEqual([
      "STP-02",
      10,
    ])
  })

  it("names a step that waits for its ID by the one it will get, as the page does", () => {
    const [first, ...others] = tableOf(saved, "steps")

    const added = {
      ...first,
      id: "new:1",
      valueClass: "NVA",
      wait: 30,
    }

    const last = others.length + 1

    expect(
      on({
        ...saved,
        lastStep: last,
        steps: [first!, added, ...others],
      }).said(LONGEST_WAITS)
    ).toEqual([
      `The longest waits at steps without value: STP-${last + 1} 30 min, STP-12 20 min, STP-06 18 min.`,
    ])
  })

  it("says nothing for a line without NVA steps", () => {
    const none = {
      ...saved,
      steps: stepsOf(saved).map((row) => ({ ...row, valueClass: "BNVA" })),
    }

    expect(on(none).warnings).toEqual([])
  })
})

it("sends the steps and nothing of the map, and can change no cell", () => {
  const rules = on({ ...saved, valueStreamMap: "SECRET DRAWING" })

  expect(rules.text).toContain("Hand-cart transfer to drum washer")
  expect(rules.text).toContain("Hand Cart (18 m)")
  expect(rules.text).not.toContain("SECRET")
  expect(rules.rule.otherScreens).toBeUndefined()
  expect(rules.leftOf(changesEverywhere(rules))).toEqual([])
})
