import type { Reader } from "@imhogen/engine/permissions"
import { eq } from "drizzle-orm"

import { projects, type ServiceTrack } from "@/db/schema"
import type { ApprovedPhaseWork, LastPhaseApproved } from "@/lib/gate"
import { phaseStatesOf } from "@/server/phases/phase-states"
import { openMarksOf } from "@/server/phases/read-marks"

import { answersInForce, wordsOf, type ProjectOnRoute } from "./approved-work"

async function projectOf(
  database: Reader,
  project: { id: string; serviceTrack?: ServiceTrack }
): Promise<ProjectOnRoute | undefined> {
  if (project.serviceTrack !== undefined) {
    return { id: project.id, serviceTrack: project.serviceTrack }
  }

  const [found] = await database
    .select({ id: projects.id, serviceTrack: projects.serviceTrack })
    .from(projects)
    .where(eq(projects.id, project.id))

  return found
}

// The approved work of every earlier phase of a project, for a last phase's screens,
// wrong-answer counts, checks, submission, PDF and export. Reads `answersInForce`
// (the one place that reads approved work), never from a draft. When `screens` is
// given, only those earlier screens' answers are included.
export async function approvedWorkForLastPhase(
  database: Reader,
  project: { id: string; serviceTrack?: ServiceTrack },
  screens?: readonly string[]
): Promise<LastPhaseApproved> {
  const found = await projectOf(database, project)

  if (!found) {
    return { phases: [], records: {} }
  }

  const [inForce, states, marks] = await Promise.all([
    answersInForce(database, found),
    phaseStatesOf(database, [found.id]),
    openMarksOf(database, found.id),
  ])

  const phases: ApprovedPhaseWork[] = []

  for (const entry of inForce) {
    const { workbook, name, gate } = entry.phase
    const standing = states.find((each) => each.workbook === workbook)
    const state = standing?.state

    phases.push({
      workbook,
      name,
      gate,
      version: entry.version,
      state,
      isThesisOnly: state === "approved_thesis_only",
      hasOpenMark: marks.some((mark) => mark.workbook === workbook),
      ...(entry.limits && { limits: await entry.limits() }),
    })
  }

  const all = wordsOf(inForce)

  const records =
    screens === undefined
      ? Object.fromEntries(all)
      : Object.fromEntries(
          screens.flatMap((toolId) =>
            all.has(toolId) ? [[toolId, all.get(toolId)]] : []
          )
        )

  return { phases, records }
}
