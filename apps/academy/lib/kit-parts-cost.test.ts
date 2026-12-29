import { describe, expect, it } from "vitest"

import type { JsonObject } from "@/db/schema"
import { tableOf } from "@/lib/gate"
import { kitPartsComparisonsOf } from "@/lib/kit-parts-cost"
import { sampleMasterBom } from "@/samples/parts"
import { prototypeSaved, sampleProtoKit } from "@/samples/prototype"

const bomSaved: JsonObject = {
  parts: tableOf(sampleMasterBom, "parts").map((row, index) => ({
    ...row,
    id: `BOM-${String(index + 1).padStart(2, "0")}`,
  })),
}

const kitsSaved = prototypeSaved(sampleProtoKit)

const withKit = (id: string, patch: JsonObject): JsonObject => ({
  ...kitsSaved,
  kits: tableOf(kitsSaved, "kits").map((row) =>
    row.id === id ? { ...row, ...patch } : row
  ),
})

describe("kitPartsComparisonsOf", () => {
  it("matches all six kits of the sheet", () => {
    const comparisons = kitPartsComparisonsOf(kitsSaved, bomSaved)

    expect(
      comparisons.map(({ id, kitCost, partsCost, standing }) => ({
        id,
        kitCost,
        partsCost,
        standing,
      }))
    ).toEqual([
      { id: "SRC-01", kitCost: 860, partsCost: 750, standing: "within" },
      { id: "SRC-02", kitCost: 740, partsCost: 505, standing: "more" },
      { id: "SRC-03", kitCost: 810, partsCost: 805, standing: "within" },
      { id: "SRC-04", kitCost: 980, partsCost: 1000, standing: "within" },
      { id: "SRC-05", kitCost: 470, partsCost: 630, standing: "less" },
      { id: "SRC-06", kitCost: 420, partsCost: 435, standing: "within" },
    ])
  })

  it("clears SRC-02 when its cost is 630 (24.8% over 505)", () => {
    const src02 = kitPartsComparisonsOf(
      withKit("SRC-02", { cost: 630 }),
      bomSaved
    ).find(({ id }) => id === "SRC-02")

    expect(src02).toMatchObject({
      kitCost: 630,
      partsCost: 505,
      standing: "within",
    })
  })

  it("gives no warning at exactly 25% above or below, and warns just beyond 25%", () => {
    // SRC-04 parts cost is 1,000 -> 1,250 and 750 are exactly 25%.
    const exactMore = kitPartsComparisonsOf(
      withKit("SRC-04", { cost: 1250 }),
      bomSaved
    ).find(({ id }) => id === "SRC-04")

    const exactLess = kitPartsComparisonsOf(
      withKit("SRC-04", { cost: 750 }),
      bomSaved
    ).find(({ id }) => id === "SRC-04")

    // SRC-02 parts cost is 505 -> 631.25 is exactly 25%.
    const exactDecimal = kitPartsComparisonsOf(
      withKit("SRC-02", { cost: 631.25 }),
      bomSaved
    ).find(({ id }) => id === "SRC-02")

    const slightlyMore = kitPartsComparisonsOf(
      withKit("SRC-02", { cost: 631.26 }),
      bomSaved
    ).find(({ id }) => id === "SRC-02")

    const slightlyLess = kitPartsComparisonsOf(
      withKit("SRC-05", { cost: 472.5 }),
      bomSaved
    ).find(({ id }) => id === "SRC-05")

    expect(exactMore?.standing).toBe("within")
    expect(exactLess?.standing).toBe("within")
    expect(exactDecimal?.standing).toBe("within")
    expect(slightlyMore?.standing).toBe("more")
    expect(slightlyLess?.standing).toBe("within")
  })

  it("multiplies the BOM parts sum by Proto Qty when two of a kit are ordered", () => {
    // SRC-02 parts sum is 505; for 2 kits, parts cost is 1,010.
    const twoWithin = kitPartsComparisonsOf(
      withKit("SRC-02", { quantity: 2, cost: 1010 }),
      bomSaved
    ).find(({ id }) => id === "SRC-02")

    const twoMore = kitPartsComparisonsOf(
      withKit("SRC-02", { quantity: 2, cost: 1300 }),
      bomSaved
    ).find(({ id }) => id === "SRC-02")

    const twoLess = kitPartsComparisonsOf(
      withKit("SRC-02", { quantity: 2, cost: 700 }),
      bomSaved
    ).find(({ id }) => id === "SRC-02")

    expect(twoWithin).toMatchObject({
      quantity: 2,
      partsCost: 1010,
      standing: "within",
    })
    expect(twoMore).toMatchObject({
      quantity: 2,
      partsCost: 1010,
      standing: "more",
    })
    expect(twoLess).toMatchObject({
      quantity: 2,
      partsCost: 1010,
      standing: "less",
    })
  })

  it("leaves out both kits when a part is shared between two kits", () => {
    // Put BOM-03 into SRC-01 too; both SRC-01 and SRC-02 share BOM-03.
    const shared = withKit("SRC-01", { parts: "BOM-01, BOM-02, BOM-03" })
    const ids = kitPartsComparisonsOf(shared, bomSaved).map(({ id }) => id)

    expect(ids).not.toContain("SRC-01")
    expect(ids).not.toContain("SRC-02")
    expect(ids).toEqual(["SRC-03", "SRC-04", "SRC-05", "SRC-06"])
  })

  it("leaves out a kit when one of its parts has no price in the BOM, or the kit is incomplete", () => {
    const bomWithoutPrice: JsonObject = {
      parts: tableOf(bomSaved, "parts").map((row) =>
        row.id === "BOM-03" ? { ...row, unitCost: null } : row
      ),
    }

    const idsNoPrice = kitPartsComparisonsOf(kitsSaved, bomWithoutPrice).map(
      ({ id }) => id
    )

    expect(idsNoPrice).not.toContain("SRC-02")
    expect(idsNoPrice).toContain("SRC-05")

    const incompleteKit = withKit("SRC-05", { name: "" })

    const idsIncomplete = kitPartsComparisonsOf(incompleteKit, bomSaved).map(
      ({ id }) => id
    )

    expect(idsIncomplete).not.toContain("SRC-05")
    expect(idsIncomplete).toContain("SRC-02")
  })
})
