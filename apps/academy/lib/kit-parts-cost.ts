import type { JsonObject } from "@imhogen/engine/db/schema"
import { picksOf } from "@imhogen/engine/fields/multi-pick"

import { tableOf } from "@/lib/gate"
import { partsOf } from "@/lib/parts-list"
import { rounded } from "@/lib/project-limits"
import { kitsOf, textIn } from "@/lib/proto-kit"
import { kitsTable } from "@/workbooks/02F/tables"

// Compares each complete kit of 02F-P6.1 against quantity × unit cost of its parts
// in 02E-P6.1, multiplied by Proto Qty. Leaves out any kit that shares a part with
// another kit or whose parts have no price. Pure function.

const SHARE_THRESHOLD = 0.25

export type KitCostStanding = "within" | "more" | "less"

export type KitPartsComparison = {
  id: string
  parts: string[]
  quantity: number
  kitCost: number
  partsCost: number
  // Signed difference divided by partsCost, rounded to 6 decimals.
  difference: number
  standing: KitCostStanding
}

export function kitPartsComparisonsOf(
  protoKitPayload: JsonObject | undefined,
  masterBomPayload: JsonObject | undefined
): KitPartsComparison[] {
  const rawRows = tableOf(protoKitPayload, kitsTable.key)
  const kits = kitsOf(protoKitPayload)

  // Count how many kits name each part (unique per kit row).
  const kitsPerPart = new Map<string, number>()

  const kitPartsByRow = rawRows.map((row) => {
    const unique = [...new Set(picksOf(textIn(row, "parts")))]

    for (const partId of unique) {
      kitsPerPart.set(partId, (kitsPerPart.get(partId) ?? 0) + 1)
    }

    return unique
  })

  const partCostById = new Map(
    partsOf(masterBomPayload).flatMap(({ id, totalCost }) =>
      id !== "" && totalCost !== undefined ? [[id, totalCost] as const] : []
    )
  )

  const results: KitPartsComparison[] = []

  for (const [index, kit] of kits.entries()) {
    const parts = kitPartsByRow[index] ?? []

    if (!kit.isComplete || kit.id === "" || parts.length === 0) {
      continue
    }

    // Leave out any kit with a part that is in another kit too, or that has no price.
    if (
      parts.some(
        (partId) =>
          (kitsPerPart.get(partId) ?? 0) > 1 || !partCostById.has(partId)
      )
    ) {
      continue
    }

    const oneKitParts = parts.reduce(
      (sum, partId) => sum + partCostById.get(partId)!,
      0
    )

    const partsCost = rounded(oneKitParts * kit.quantity)

    if (partsCost <= 0) {
      continue
    }

    const difference = rounded((kit.cost - partsCost) / partsCost)
    const share = rounded(Math.abs(kit.cost - partsCost) / partsCost)

    const standing: KitCostStanding =
      share > SHARE_THRESHOLD
        ? kit.cost > partsCost
          ? "more"
          : "less"
        : "within"

    results.push({
      id: kit.id,
      parts,
      quantity: kit.quantity,
      kitCost: kit.cost,
      partsCost,
      difference,
      standing,
    })
  }

  return results
}
