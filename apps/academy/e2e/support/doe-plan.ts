import { withGivenIds } from "@imhogen/engine/records/kept-ids"

import { toolRecords } from "@/db/schema"
import {
  DOE_PLAN,
  INSTRUMENT_LOG,
  RESEARCH_AIMS,
  SUBSYSTEMS_AND_TRL,
} from "@/lib/tool-id"
import { sampleDoePlan } from "@/scripts/db/seed-experiments"
import { sampleSubsystems } from "@/scripts/db/seed-feasibility"
import { sampleInquiry } from "@/scripts/db/seed-inquiry"
import { sampleInstruments } from "@/scripts/db/seed-investigation"
import { movePhase, openPhase } from "@/server/phases/change-phases"
import { saveScreen } from "@/server/phases/save-screen"
import { lockProject } from "@/server/projects/with-project"
import { askForPlanApproval } from "@/server/test-plan/review-plan"

import { asPerson, openFeasibility, withDatabase } from "./data"

// A research project whose sixth phase is open, with the sample test plan filled in and
// the rows of earlier phases that it picks from.
export async function makeTestPlan({ isAsked = false } = {}) {
  const made = await openFeasibility()
  const { project, leader, supervisor } = made
  const projectId = project.id

  await withDatabase(async (database) => {
    await database.transaction(async (transaction) => {
      await lockProject(transaction, projectId)

      const by = { transaction, actor: supervisor.id, projectId }
      const now = new Date()

      await movePhase(by, {
        workbook: "04E",
        from: "open",
        to: "approved",
        now,
      })
      await openPhase(by, { workbook: "04F", now })
    })

    for (const [toolId, values] of [
      [RESEARCH_AIMS, sampleInquiry],
      [INSTRUMENT_LOG, sampleInstruments],
      [SUBSYSTEMS_AND_TRL, sampleSubsystems],
    ] as const) {
      await database.insert(toolRecords).values({
        projectId,
        toolId,
        state: "locked",
        payload: withGivenIds(toolId, undefined, values),
      })
    }

    const ctx = asPerson(database, leader)

    await saveScreen({
      ctx,
      input: { projectId, toolId: DOE_PLAN, values: sampleDoePlan },
    })

    if (isAsked) {
      await askForPlanApproval({ ctx, input: { projectId } })
    }
  })

  return made
}
