import type { GridPick } from "@imhogen/engine/fields/item-grid"
import type { Reader } from "@imhogen/engine/permissions"
import { and, eq } from "drizzle-orm"

import { projectPhases } from "@/db/schema"
import { judge } from "@/lib/concept-choice"
import { limitsOfWorkbook } from "@/server/limits/limits-of-phase"

import { recordsOf } from "./phase-work"

const WORKBOOK = "02B"

export type ApprovedWinner = {
  // C1, and its name.
  id: string
  name: string
  // The solution picked in each row of the Morph Matrix, in its order.
  picks: ({ row: string; functionName: string } & GridPick)[]
  // In GHS.
  cost: number
  believe: number
  pugh: number
}

// The concept a product design project goes on with, from its approved second phase: its
// records and the limits kept with the approval. Every later phase asks here and never
// works out a winner itself. Undefined while that phase is not approved, also while it
// is open for a change. It asks nobody who they are: the caller has let the person in.
export async function approvedWinner(
  database: Reader,
  projectId: string
): Promise<ApprovedWinner | undefined> {
  const [phase] = await database
    .select({ state: projectPhases.state })
    .from(projectPhases)
    .where(
      and(
        eq(projectPhases.projectId, projectId),
        eq(projectPhases.workbook, WORKBOOK)
      )
    )

  if (phase?.state !== "approved") {
    return undefined
  }

  const records = await recordsOf(database, {
    projectId,
    track: "AC-PD",
    workbook: WORKBOOK,
  })

  const { winner } = judge({
    records: Object.fromEntries(
      records.map(({ toolId, payload }) => [toolId, payload])
    ),
    limits: await limitsOfWorkbook(database, { projectId, workbook: WORKBOOK }),
  })

  if (
    winner?.cost === undefined ||
    winner.believe === undefined ||
    winner.pugh === undefined
  ) {
    return undefined
  }

  const { id, name, cost, believe, pugh, path } = winner

  return {
    id,
    name,
    picks: path.flatMap(({ row, functionName, pick }) =>
      pick ? [{ row, functionName, ...pick }] : []
    ),
    cost,
    believe,
    pugh,
  }
}
