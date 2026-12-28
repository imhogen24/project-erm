import type { JsonObject } from "@imhogen/engine/db/schema"
import { describe, expect, it } from "vitest"

import { tableOf } from "@/lib/gate"
import { liveValues, problemsIn } from "@/lib/live-values"
import { SCOPE_AND_TWI } from "@/lib/tool-id"
import { withAdded, withoutRow, withRow } from "@/workbooks/03F/testing"
import { scope } from "@/workbooks/03G/testing"

import { sopsOf, stepsOf, totalMinutesOf } from "./work-instructions"

const live = (payload: JsonObject) => liveValues(SCOPE_AND_TWI, payload)!

const defined = (payload: JsonObject) =>
  tableOf(live(payload), "sops").map((row) => row.defined)

describe("the SOPs", () => {
  it("are all defined with the sheet's answers, the whole line included", () => {
    expect(defined(scope)).toEqual(Array(5).fill("Yes"))
    expect(live(scope).sopsDefined).toBe("5 of 5")
    expect(sopsOf(scope).map(({ machines }) => machines)).toEqual([
      ["EQ-01"],
      ["EQ-02"],
      ["EQ-03", "EQ-04", "EQ-05"],
      ["EQ-06", "EQ-07", "EQ-08", "EQ-09", "EQ-10"],
      [],
    ])
  })

  it.each(["name", "role", "boundary", "skill", "rev"])(
    "are not defined without %s",
    (column) => {
      const changed = withRow(scope, "sops", 2, { [column]: " " })

      expect(defined(changed)[2]).toBe("No")
      expect(live(changed).sopsDefined).toBe("4 of 5")
    }
  )

  it("say '-' in a row nobody has written in", () => {
    const changed = withAdded(scope, "sops", { id: "SOP-06" })

    expect(defined(changed)[5]).toBe("-")
    expect(live(changed).sopsDefined).toBe("5 of 6")
  })
})

describe("the steps", () => {
  it("add up to 45 minutes, with a visual reference each", () => {
    expect(live(scope)).toMatchObject({
      stepsWithVisual: "10 of 10",
      totalMinutes: "45",
    })
  })

  it("follow a time as it is typed, without what decimals leave behind", () => {
    expect(
      live(withRow(scope, "steps", 0, { minutes: 4.5 })).totalMinutes
    ).toBe("46")

    const small = {
      steps: [{ minutes: 0.1 }, { minutes: 0.2 }],
    }

    expect(totalMinutesOf(small)).toBe(0.3)
    expect(live({ steps: [{}] }).totalMinutes).toBe("-")
  })

  it.each([0, -1])("take no time of %d", (minutes) => {
    const changed = withRow(scope, "steps", 0, { minutes })

    expect(stepsOf(changed)[0]).toMatchObject({ isComplete: false })
    expect(live(changed)).toMatchObject({
      stepsWithVisual: "9 of 10",
      totalMinutes: "41.5",
    })
    expect(problemsIn(SCOPE_AND_TWI, changed)).toEqual([
      {
        field: "steps",
        row: 0,
        column: "minutes",
        message: "Must be more than 0",
      },
    ])
  })

  it("are not complete once their SOP is removed", () => {
    expect(
      stepsOf(withoutRow(scope, "sops", 0)).map(({ isComplete }) => isComplete)
    ).toEqual([false, false, ...Array(8).fill(true)])
  })

  it("count without a visual reference in the second number only", () => {
    const changed = withRow(scope, "steps", 3, { visual: "No" })

    expect(live(changed).stepsWithVisual).toBe("9 of 10")
    expect(stepsOf(changed)[3]).toMatchObject({
      isComplete: true,
      hasVisual: false,
    })
  })
})
