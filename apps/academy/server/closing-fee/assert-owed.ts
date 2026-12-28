import { EngineError } from "@imhogen/engine/errors"
import type { Reader } from "@imhogen/engine/permissions"

import { closingFeeMessages } from "@/lib/closing-payment"
import { routes } from "@/lib/project-routes"
import { phasesOf } from "@/server/phases/read-phases"
import { projectNotFound } from "@/server/projects/project-errors"
import type { Project } from "@/server/projects/with-project"
import { closingFeeOf } from "@/server/workspaces/closing-fee"

// Whether the last phase of the project has opened, from when its closing fee shows.
export async function hasLastPhase(
  database: Reader,
  { id, serviceTrack }: Pick<Project, "id" | "serviceTrack">
): Promise<boolean> {
  const last = routes[serviceTrack].phases.at(-1)?.workbook

  return (await phasesOf(database, id)).some(
    ({ workbook, state }) => workbook === last && state !== "skipped"
  )
}

// Refuses a payment for a project that owes no closing fee now. Where the page is not
// there, neither is its action.
export async function assertOwed(
  database: Reader,
  project: Pick<Project, "id" | "serviceTrack">
): Promise<void> {
  const answer = await closingFeeOf(database, project.id)

  if (answer === "not_asked" || !(await hasLastPhase(database, project))) {
    throw projectNotFound()
  }

  if (answer !== "owed") {
    throw new EngineError(
      "INVALID_STATE",
      answer === "settled"
        ? closingFeeMessages.paidAlready
        : closingFeeMessages.nothingOwed
    )
  }
}
