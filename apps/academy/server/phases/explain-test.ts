import type { ActionContext } from "@imhogen/engine/context"

import { failedTestMessages } from "@/lib/failed-tests"
import { explainTestFields, type ExplainTestFields } from "@/lib/phase-fields"
import { changeProject } from "@/server/projects/with-project"
import { invalidInput } from "@/server/workspaces/workspace-errors"

import { holdOpenPhase } from "./hold-phase"
import { passRefused } from "./phase-errors"
import { workOf } from "./phase-work"
import { saveExplanations } from "./test-explanations"

// Says why a test of a phase failed, or was not run, and what should be done next. Any
// student on the project, while the phase is open, also before its target date. It is
// part of the work that is signed: another text ends the signatures given before.
export async function explainTest({
  ctx,
  input: { projectId, workbook, testId, ...input },
  now = new Date(),
}: {
  ctx: ActionContext
  input: ExplainTestFields & {
    projectId: string
    workbook: string
    testId: string
  }
  now?: Date
}): Promise<void> {
  await changeProject({ ctx, projectId }, async (inside) => {
    const { transaction, actor, project } = inside
    const { phase } = await holdOpenPhase(inside, workbook)

    const { tests } = await workOf(
      transaction,
      { projectId, track: project.serviceTrack, workbook: phase.workbook },
      { hold: true }
    )

    const test = tests.find(({ id }) => id === testId)

    if (!test) {
      throw passRefused(failedTestMessages.didNotFail)
    }

    if (test.kind === "Safety") {
      throw passRefused(failedTestMessages.safety(test.id))
    }

    const parsed = explainTestFields.safeParse(input)

    if (!parsed.success) {
      throw invalidInput(parsed.error)
    }

    await saveExplanations(
      { transaction, actor, projectId },
      {
        workbook: phase.workbook,
        texts: [{ testId: test.id, ...parsed.data }],
        now,
      }
    )
  })
}
