import type { ToolRecord } from "@imhogen/engine/records/record"

import { routes } from "@/lib/project-routes"
import { recordsOf } from "@/server/phases/phase-work"
import { alreadySubmitted } from "@/server/phases/phase-errors"
import { holdOpenPhase, holdPhase } from "@/server/phases/hold-phase"
import { assertSupervises } from "@/server/phases/supervises"
import { projectNotFound } from "@/server/projects/project-errors"
import type { InProject } from "@/server/projects/with-project"

import { reviewedChaptersOf, type ChapterNow } from "./reviewed-chapters"

// Everything about the review of a thesis happens only while its phase is open. Each
// holds that phase until the transaction ends, after the project and the supervisor's
// request, and before a chapter's record or a point of feedback.

const lastWorkbookOf = ({ project }: Pick<InProject, "project">) =>
  routes[project.serviceTrack].phases.at(-1)!.workbook

export const holdForTeam = (inside: InProject) =>
  holdOpenPhase(inside, lastWorkbookOf(inside))

export async function holdForSupervisor(inside: InProject): Promise<void> {
  await assertSupervises(inside)

  const { stored } = await holdPhase(inside, lastWorkbookOf(inside))

  if (stored.state !== "open") {
    throw alreadySubmitted()
  }
}

// A chapter as it is now, with every record of the phase held, so that it stays so. One
// that is left out is not there.
export async function holdChapter(
  { transaction, project }: InProject,
  toolId: string
): Promise<ChapterNow & { records: ToolRecord[] }> {
  const records = await recordsOf(
    transaction,
    {
      projectId: project.id,
      track: project.serviceTrack,
      workbook: lastWorkbookOf({ project }),
    },
    { hold: true }
  )

  const [now] = await reviewedChaptersOf(transaction, project, [toolId])

  if (!now || now.chapter.leftOut !== undefined) {
    throw projectNotFound()
  }

  return { ...now, records }
}
