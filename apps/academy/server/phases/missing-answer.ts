import type { ActionContext } from "@imhogen/engine/context"
import type { FieldError } from "@imhogen/engine/records/validate"

import type { Phase, ServiceTrack } from "@/lib/project-routes"
import { answerPlace } from "@/lib/project-paths"

import { workOf } from "./phase-work"

// What is wrong with the answer a link leads to (missingAnswerPath), as the phase's page
// counts it. Nothing once it is answered, or for a place the address made up: only the
// place is taken from there, never a word. It does not ask who reads: the caller does.
export const readMissingAnswer = ({
  ctx: { database },
  input: { projectId, track, phase, toolId, place },
}: {
  ctx: ActionContext
  input: {
    projectId: string
    track: ServiceTrack
    phase: Phase
    toolId: string
    place: string
  }
}): Promise<FieldError | undefined> =>
  database.transaction(
    async (transaction) => {
      const { wrongAnswers } = await workOf(transaction, {
        projectId,
        track,
        workbook: phase.workbook,
      })

      return wrongAnswers
        .get(toolId)
        ?.errors.find((error) => answerPlace(error) === place)
    },
    { isolationLevel: "repeatable read", accessMode: "read only" }
  )
