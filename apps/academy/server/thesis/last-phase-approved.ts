import type { Reader } from "@imhogen/engine/permissions"
import { eq } from "drizzle-orm"

import { projects, type ServiceTrack } from "@/db/schema"
import type { ApprovedPhaseWork, LastPhaseApproved } from "@/lib/gate"
import { approvalsInForce } from "@/server/phases/approvals"
import { phaseStatesOf } from "@/server/phases/phase-states"
import { skipOf } from "@/server/phases/read-road"
import { phasesOf } from "@/server/phases/read-phases"
import { openMarksOf } from "@/server/phases/read-marks"

import { answersInForce, wordsOf, type ProjectOnRoute } from "./approved-work"

async function projectOf(
  database: Reader,
  project: { id: string; serviceTrack?: ServiceTrack }
): Promise<(ProjectOnRoute & { isFinished: boolean }) | undefined> {
  const [found] = await database
    .select({ serviceTrack: projects.serviceTrack, status: projects.status })
    .from(projects)
    .where(eq(projects.id, project.id))

  return (
    found && {
      id: project.id,
      serviceTrack: project.serviceTrack ?? found.serviceTrack,
      isFinished: found.status === "completed",
    }
  )
}

// The approved work of every earlier phase of a project, for a last phase's screens,
// wrong-answer counts, checks, submission, PDF and export, and whether the project has
// its final approval. Reads `answersInForce`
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

  // Nothing is asked again on the usual road, where no phase is left out.
  const road = inForce.some(({ isSkipped }) => isSkipped)
    ? {
        track: found.serviceTrack,
        phases: await phasesOf(database, found.id),
        approvals: await approvalsInForce(database, [found.id]),
      }
    : undefined

  for (const entry of inForce) {
    const { workbook, name, gate } = entry.phase
    const standing = states.find((each) => each.workbook === workbook)
    const state = standing?.state
    const skip = road && skipOf(road, workbook)

    phases.push({
      workbook,
      name,
      gate,
      version: entry.version,
      state,
      isThesisOnly: state === "approved_thesis_only",
      hasOpenMark: marks.some((mark) => mark.workbook === workbook),
      ...(skip && {
        skipped: {
          by: `P${skip.phase.number}`,
          result: skip.result,
          why: skip.why,
        },
      }),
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

  return { phases, records, isFinished: found.isFinished }
}
