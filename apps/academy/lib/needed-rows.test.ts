import { describe, expect, it } from "vitest"

import { hasRouteRows, isNeededOn, unneededRowsOf } from "@/lib/needed-rows"
import { PARITY_INDEX, TAG_PARITY, VAULT_LOCK } from "@/lib/tool-id"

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
