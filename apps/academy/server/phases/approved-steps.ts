import type { Reader } from "@imhogen/engine/permissions"
import { and, eq, ne } from "drizzle-orm"

import { toolRecords } from "@/db/schema"
import { isApproved } from "@/lib/phase-state"
import {
  figuresOf,
  stepsOf,
  type ProcessStep,
  type StepFigures,
} from "@/lib/process-steps"
import { PROCESS_SEQUENCE } from "@/lib/tool-id"

import { phaseStatesOf } from "./phase-states"

export type ApprovedSteps = {
  // In the order of the process, each with its times and its class.
  steps: ProcessStep[]
  // What they add up to.
  figures: StepFigures
}

// The steps of the process as the supervisor approved them, for the later phases of the
// route, such as the capacity of P2. Nothing while 03A is not approved, also while it
// is open for a change. It checks nobody: whoever calls it has opened the project.
export async function approvedSteps(
  database: Reader,
  projectId: string
): Promise<ApprovedSteps | undefined> {
  const phase = (await phaseStatesOf(database, [projectId])).find(
    ({ workbook }) => workbook === "03A"
  )

  if (!phase || !isApproved(phase.state)) {
    return undefined
  }

  const [record] = await database
    .select({ payload: toolRecords.payload })
    .from(toolRecords)
    .where(
      and(
        eq(toolRecords.projectId, projectId),
        eq(toolRecords.toolId, PROCESS_SEQUENCE),
        ne(toolRecords.state, "void")
      )
    )

  const steps = stepsOf(record?.payload)

  return { steps, figures: figuresOf(steps) }
}
