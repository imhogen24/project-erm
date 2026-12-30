import { withoutLastNumbers } from "@imhogen/engine/records/kept-ids"

import type { JsonObject } from "@/db/schema"
import {
  FIELD_LOG,
  INSTRUMENT_LOG,
  PRE_TEST,
  PROOF_AND_BOUNDARY,
  RAW_TEST_DATA,
  TRIAL_LOG,
} from "@/lib/tool-id"
import {
  fieldRecords,
  fullPlantProof,
  loosePreTest,
  runLeftOut,
  writtenAnswers,
  writtenProvider,
} from "@/scripts/db/samples/rdp-495"
import { atKnust } from "@/scripts/db/seed-data"
import { sampleFailedTrials } from "@/scripts/db/seed-proof"
import { checkScreen } from "@/server/ai-check/check-screen"
import { savedAs } from "@/server/ai-check/testing-rules"
import { saveScreen } from "@/server/phases/save-screen"

import {
  asPerson,
  makeReadyProject,
  openFieldInvestigation,
  putOnPlan,
  recordOf,
  saveAs,
  withDatabase,
} from "./data"
import { makeProof } from "./proof"
import { makeTestData } from "./test-data"

type Made = Pick<
  Awaited<ReturnType<typeof makeReadyProject>>,
  "project" | "leader"
>

// Puts the project on Studio AI, with what an AI would say waiting on these screens.
async function withSuggestions(
  { project, leader }: Made,
  toolIds: (keyof typeof writtenAnswers)[]
) {
  await putOnPlan(project.workspace.id, "studio_ai")
  await withDatabase(async (database) => {
    for (const toolId of toolIds) {
      await checkScreen({
        ctx: asPerson(database, leader),
        input: { projectId: project.id, toolId },
        provider: writtenProvider(writtenAnswers[toolId]),
      })
    }
  })
}

// The three projects of the sample of RDP-495, each one of its own.
export async function makeOddReading() {
  const made = await makeReadyProject({ output: "research", researchFirst: "" })
  const { leader, project } = made

  await openFieldInvestigation(made)

  const by = {
    name: leader.name,
    email: leader.email,
    details: atKnust("student", "+233 20 000 0000"),
  }

  for (const { toolId, values } of fieldRecords(by)) {
    await saveAs(leader, project.id, toolId, values)
  }

  await withSuggestions(made, [INSTRUMENT_LOG, FIELD_LOG])

  return made
}

// Other answers on a screen that is filled in.
async function saveAgain(
  { leader, project }: Made,
  toolId: string,
  values: JsonObject
) {
  const { updatedAt } = (await recordOf(project.id, toolId))!

  await withDatabase((database) =>
    saveScreen({
      ctx: asPerson(database, leader),
      input: {
        projectId: project.id,
        toolId,
        // The rows keep the IDs they have.
        values: withoutLastNumbers(toolId, savedAs(toolId, values)),
        expectedUpdatedAt: updatedAt,
      },
    })
  )
}

export async function makeRunLeftOut() {
  const made = await makeTestData()

  await saveAgain(made, PRE_TEST, loosePreTest)
  await saveAgain(made, RAW_TEST_DATA, runLeftOut)
  await withSuggestions(made, [PRE_TEST, RAW_TEST_DATA])

  return made
}

export async function makeFailedTrial() {
  const made = await makeProof()

  await saveAgain(made, PROOF_AND_BOUNDARY, fullPlantProof)
  await saveAgain(made, TRIAL_LOG, sampleFailedTrials)
  await withSuggestions(made, [PROOF_AND_BOUNDARY, TRIAL_LOG])

  return made
}
