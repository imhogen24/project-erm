import { z } from "zod"

import type { JsonObject } from "@/db/schema"
import type { Transaction } from "@imhogen/engine/audit"
import { lockedPayload } from "@imhogen/engine/records/project-reads"

type Reader = Pick<Transaction, "select">

// P4.2a, the concept synthesis of the main functions, Workbook 5 Tier 1.
export const CONCEPT_SYNTHESIS = "P4.2a"

const functions = z
  .object({
    functions: z
      .array(
        z.object({ name: z.string().trim().catch("") }).catch({ name: "" })
      )
      .catch([]),
  })
  .catch({ functions: [] })

// One row per function on the project's locked P3b.1, in FID order, with
// its name; the FID is the row's number. The grid starts with Concept A.
export async function conceptSynthesisRows(
  database: Reader,
  projectId: string
): Promise<JsonObject[]> {
  const { functions: rows } = functions.parse(
    await lockedPayload(database, projectId, "P3b.1")
  )

  return rows.map((row) => ({ name: row.name }))
}

// Where P4.2a starts before the AE saves anything: one row per P3b.1
// function and Concept A with no picks.
export async function conceptSynthesisStart(
  database: Reader,
  projectId: string
): Promise<JsonObject> {
  const rows = await conceptSynthesisRows(database, projectId)

  if (rows.length === 0) return {}

  return {
    synthesis: {
      rows,
      concepts: [{ cells: rows.map(() => ({})) }],
      remarks: rows.map(() => ""),
    },
  }
}

// P4.2b, the concept synthesis of the evoked functions, Workbook 5 Tier 1.
// It completes P4.2a's concepts: the same concepts, one row per evoked
// function of the project's locked P3b.2.
export const EVOKED_CONCEPT_SYNTHESIS = "P4.2b"

const evokedFunctions = z
  .object({
    evokedFunctions: z
      .array(
        z.object({ name: z.string().trim().catch("") }).catch({ name: "" })
      )
      .catch([]),
  })
  .catch({ evokedFunctions: [] })

const concepts = z
  .object({ concepts: z.array(z.unknown()).catch([]) })
  .catch({ concepts: [] })

// One row per evoked function on the project's locked P3b.2, in EFID order,
// with its name; the EFID is the row's number.
export async function evokedConceptSynthesisRows(
  database: Reader,
  projectId: string
): Promise<JsonObject[]> {
  const { evokedFunctions: rows } = evokedFunctions.parse(
    await lockedPayload(database, projectId, "P3b.2")
  )

  return rows.map((row) => ({ name: row.name }))
}

// How many concepts a tool's locked concept grid holds (Concept A, B, C...),
// such as P4.2a's synthesis.
export async function lockedConceptCount(
  database: Reader,
  projectId: string,
  source: { tool: string; field: string } = {
    tool: CONCEPT_SYNTHESIS,
    field: "synthesis",
  }
): Promise<number> {
  const payload = await lockedPayload(database, projectId, source.tool)

  return concepts.parse(payload?.[source.field]).concepts.length
}

// Where P4.2b starts before the AE saves anything: one row per P3b.2 evoked
// function and one column per P4.2a concept, with no picks.
export async function evokedConceptSynthesisStart(
  database: Reader,
  projectId: string
): Promise<JsonObject> {
  const [rows, count] = await Promise.all([
    evokedConceptSynthesisRows(database, projectId),
    lockedConceptCount(database, projectId),
  ])

  if (rows.length === 0) return {}

  return {
    synthesis: {
      rows,
      concepts: Array.from({ length: count }, () => ({
        cells: rows.map(() => ({})),
      })),
      remarks: rows.map(() => ""),
    },
  }
}
