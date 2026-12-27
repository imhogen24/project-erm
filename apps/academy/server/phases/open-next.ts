import type { Workbook } from "@/db/workbook-list"
import { opensAfter } from "@/lib/phase-road"
import { phaseOfRoute, type Phase } from "@/lib/project-routes"
import type { InProject } from "@/server/projects/with-project"

import { openPhase } from "./change-phases"
import { changeFacts } from "./read-changes"

// A phase that used data which changed in another one.
export type Marked = { phase: Phase; changed: Phase }

// Opens what comes next on the road once this phase is approved, if that never opened
// or was skipped. Returns it, with the marks made while it was skipped, which nobody
// was told of. The caller has the project locked, and calls this last, once every
// screen is locked: the engine tells the team of each screen it finds newly open as
// one locks.
export async function openNext(
  { transaction, actor, project }: InProject,
  { workbook, now }: { workbook: Workbook; now: Date }
): Promise<{ next?: Phase; marked: Marked[] }> {
  const next = opensAfter(await changeFacts(transaction, project), workbook)

  if (!next) {
    return { marked: [] }
  }

  await openPhase(
    { transaction, actor, projectId: project.id },
    { workbook: next.workbook, now }
  )

  const { openMarks } = await changeFacts(transaction, project)

  const changedIn = new Set(
    openMarks
      .filter((mark) => mark.workbook === next.workbook)
      .map((mark) => mark.changedIn)
  )

  return {
    next,
    marked: [...changedIn].map((changed) => ({
      phase: next,
      // A mark names a phase of the project's own route.
      changed: phaseOfRoute(project.serviceTrack, changed)!,
    })),
  }
}
