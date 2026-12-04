import type { JsonObject } from "@/db/schema"
import type { Transaction } from "@/server/audit/audit"
import { namedRows } from "@/server/records/options-from"

type Reader = Pick<Transaction, "select">

// CATK1.3, the requirements by life phase, the third tool of Workbook 5.
export const LIFE_PHASE_REQUIREMENTS = "CATK1.3"

// Where CATK1.3 starts before the LE saves anything: one requirement row
// per life phase on the project's locked CATK1.2, in its order, with its
// Life Phase and Source on that phase. The LE can change both.
export async function lifePhaseRequirementsStart(
  database: Reader,
  projectId: string
): Promise<JsonObject> {
  const phases = await namedRows(database, projectId, {
    tool: "CATK1.2",
    field: "lifePhaseAnalysis",
    column: "lifePhase",
  })

  return {
    requirements: phases.map((phase) => ({ lifePhase: phase, source: phase })),
  }
}
