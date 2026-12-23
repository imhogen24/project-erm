import { z } from "zod"

import type { JsonObject } from "@/db/schema"
import type { Transaction } from "@imhogen/engine/audit"
import { lockedPayload } from "@imhogen/engine/records/project-reads"

type Reader = Pick<Transaction, "select">

// D6.5.2, the master model decomposition, the third tool of Workbook 6's
// Drafting folder.
export const MASTER_MODEL_DECOMPOSITION = "D6.5.2"

// P6.2's levels below Level Zero, the whole product, in order, and the
// D6.5.2 Level each fills.
const treeLevels = [
  ["levelOne", "level1"],
  ["levelTwo", "level2"],
  ["levelThree", "level3"],
  ["levelFour", "level4"],
] as const

const tree = z
  .object({
    tree: z.array(z.record(z.string(), z.unknown())).catch([]),
  })
  .catch({ tree: [] })

const name = z.string().trim().catch("")

// The rows a tree's branches make: every path from its top down to each
// sub-assembly and part, each once, in the tree's order, such as "Frames
// and Extras", then "Frames and Extras / FR023:1". Each row holds its path
// in Level 1 on, its Hierarchy Level the deepest of them, and Sub-Assembly
// as its Category Type when another path runs through it.
export function decompositionRows(branches: JsonObject[]): JsonObject[] {
  const paths = branches.map((branch) => {
    const names = treeLevels.map(([from]) => name.parse(branch[from]))
    const end = names.indexOf("")

    return end === -1 ? names : names.slice(0, end)
  })

  const seen = new Set<string>()
  const rows: string[][] = []

  for (const path of paths) {
    for (let depth = 1; depth <= path.length; depth += 1) {
      const prefix = path.slice(0, depth)
      const key = JSON.stringify(prefix)

      if (!seen.has(key)) {
        seen.add(key)
        rows.push(prefix)
      }
    }
  }

  const parents = new Set(rows.map((row) => JSON.stringify(row.slice(0, -1))))

  return rows.map((path) => {
    const row: JsonObject = {
      hierarchyLevel: `Level ${path.length}`,
      ...Object.fromEntries(
        path.map((each, index) => [treeLevels[index]![1], each])
      ),
    }

    if (parents.has(JSON.stringify(path))) {
      row.categoryType = "Sub-Assembly"
    }

    return row
  })
}

// Where D6.5.2 starts before the LE saves anything: one row per
// sub-assembly and part of the project's locked P6.2 tree. The LE can
// change every cell and add or remove rows; P6.2 stays as it was.
export async function masterModelStart(
  database: Reader,
  projectId: string
): Promise<JsonObject> {
  const { tree: branches } = tree.parse(
    await lockedPayload(database, projectId, "P6.2")
  )

  // SAFETY: each branch is a parsed record of JSON cells from the payload.
  return { items: decompositionRows(branches as JsonObject[]) }
}
