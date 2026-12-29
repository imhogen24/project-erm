import type { JsonObject } from "@imhogen/engine/db/schema"
import { describe, expect, it } from "vitest"

import type { Workbook } from "@/db/workbook-list"
import { tableOf } from "@/lib/gate"
import {
  hasRouteRows,
  isNeededOn,
  unneededRowsOf,
  withStartsOfRows,
  withUnneededRows,
} from "@/lib/needed-rows"
import {
  PARITY_INDEX,
  RESEARCH_PARITY,
  TAG_PARITY,
  VAULT_LOCK,
} from "@/lib/tool-id"
import { researchParity } from "@/workbooks/04H/research-parity"

describe("the rows a route does not need", () => {
  it("are the audits about phases it leaves out", () => {
    expect(unneededRowsOf(TAG_PARITY, "AC-PR-A").get("audits")).toEqual([
      0, 1, 2, 3,
    ])
    expect(unneededRowsOf(TAG_PARITY, "AC-PR-B").get("audits")).toEqual([])
  })

  it("are the hours of phases it leaves out, and never the setup or the last two", () => {
    expect(unneededRowsOf(VAULT_LOCK, "AC-PR-A").get("hours")).toEqual([
      3, 4, 5,
    ])
    expect(unneededRowsOf(VAULT_LOCK, "AC-PR-B").get("hours")).toEqual([1, 2])
  })

  it("are the audits about a phase that is skipped", () => {
    const of = (skipped: readonly Workbook[]) =>
      unneededRowsOf(RESEARCH_PARITY, "AC-RD", skipped).get("audits")

    expect(of([])).toEqual([])
    expect(of(["04G"])).toEqual([3])
    expect(of(["04F", "04G"])).toEqual([2, 3])
  })

  it("start again on what the table starts with once they are needed, and keep an emptied cell", () => {
    const rows: JsonObject[] = [
      { id: "QA-01", check: "Pass" },
      { id: "QA-02", check: "" },
      { id: "QA-03" },
      { id: "QA-04" },
    ]

    const checksOf = (unneeded: number[]) =>
      tableOf(
        withStartsOfRows(
          withUnneededRows(researchParity, new Map([["audits", unneeded]])),
          { audits: rows }
        ),
        "audits"
      ).map(({ check }) => check)

    expect(checksOf([3])).toEqual(["Pass", "", "Pending", undefined])
    expect(checksOf([])).toEqual(["Pass", "", "Pending", "Pending"])
  })

  it("are none on a screen where no row names a phase", () => {
    expect(hasRouteRows(TAG_PARITY)).toBe(true)
    expect(hasRouteRows(PARITY_INDEX)).toBe(false)
    expect(unneededRowsOf(PARITY_INDEX, "AC-PD").size).toBe(0)
  })

  it("need every phase they name", () => {
    expect(isNeededOn(["03C", "03D"], ["03C", "03D", "03E"])).toBe(true)
    expect(isNeededOn(["03C", "03D"], ["03D", "03E"])).toBe(false)
  })
})
