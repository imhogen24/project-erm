import { toolRecords } from "@/db/schema"
import { BELIEVE_AND_PUGH, MASTER_SPEC } from "@/lib/tool-id"

import { sampleChoiceSettled } from "../../scripts/db/seed-concept-choice"
import { thesisLead } from "../../scripts/db/samples/rdp-399"
import { firstPhase } from "../../scripts/db/seed-data"

import { withDatabase } from "./data"
import { makeThesis } from "./thesis"

// A thesis whose first two phases have an approved screen each: the master specification
// and the choice of the concept.
export async function makeThesisWithWork(
  chapters?: Parameters<typeof makeThesis>[0]
) {
  const made = await makeThesis(chapters)

  const spec = firstPhase(thesisLead, thesisLead).find(
    ({ toolId }) => toolId === MASTER_SPEC
  )!

  await withDatabase((database) =>
    database.insert(toolRecords).values(
      [
        { toolId: MASTER_SPEC, payload: spec.values },
        { toolId: BELIEVE_AND_PUGH, payload: sampleChoiceSettled },
      ].map((record) => ({
        ...record,
        projectId: made.project.id,
        state: "locked" as const,
      }))
    )
  )

  return made
}
