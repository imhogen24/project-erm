import { and, eq, inArray, isNull, ne } from "drizzle-orm"
import { alias } from "drizzle-orm/pg-core"

import {
  people,
  phaseChangeRequests,
  phaseMarks,
  phaseSubmissions,
  projectPhases,
} from "@/db/schema"
import type { InboxRow } from "@/lib/inbox"
import { phaseCode } from "@/lib/phase-changes"
import { markStatus } from "@/lib/phase-marks"
import { markPath } from "@/lib/project-paths"
import { phaseOfRoute } from "@/lib/project-routes"

import { idsOf, shownProject, type InboxPerson } from "./inbox-person"

// The marks a student's team must check, on phases that are not skipped.
export async function marksToCheck({
  database,
  projects,
}: InboxPerson): Promise<InboxRow[]> {
  const mine = projects.filter(({ isStudent }) => isStudent)

  if (mine.length === 0) {
    return []
  }

  const asker = alias(people, "asker")
  const approver = alias(people, "approver")
  const reopener = alias(people, "reopener")

  const rows = await database
    .select({
      mark: phaseMarks,
      phaseState: projectPhases.state,
      changedIn: phaseChangeRequests.workbook,
      asker: asker.name,
      approver: approver.name,
      reopener: reopener.name,
    })
    .from(phaseMarks)
    .innerJoin(
      phaseChangeRequests,
      eq(phaseChangeRequests.id, phaseMarks.changeRequestId)
    )
    .innerJoin(
      projectPhases,
      and(
        eq(projectPhases.projectId, phaseMarks.projectId),
        eq(projectPhases.workbook, phaseMarks.workbook)
      )
    )
    // The approval of the changed work, which made the mark. Its supervisor may be
    // another than the one who let the phase be opened.
    .leftJoin(
      phaseSubmissions,
      and(
        eq(phaseSubmissions.projectId, phaseChangeRequests.projectId),
        eq(phaseSubmissions.workbook, phaseChangeRequests.workbook),
        eq(phaseSubmissions.decision, "approved"),
        eq(phaseSubmissions.decidedAt, phaseChangeRequests.appliedAt)
      )
    )
    .leftJoin(asker, eq(asker.id, phaseMarks.askedAgainBy))
    .leftJoin(approver, eq(approver.id, phaseSubmissions.decidedBy))
    .leftJoin(reopener, eq(reopener.id, phaseChangeRequests.decidedBy))
    .where(
      and(
        inArray(phaseMarks.projectId, idsOf(mine)),
        isNull(phaseMarks.closedAt),
        ne(projectPhases.state, "skipped")
      )
    )

  return rows
    .filter(
      ({ mark, phaseState }) => markStatus(mark, phaseState) === "to_check"
    )
    .flatMap(({ mark, changedIn, ...by }): InboxRow[] => {
      const project = mine.find(({ id }) => id === mark.projectId)!
      const phase = phaseOfRoute(project.track, mark.workbook)
      const changed = phaseOfRoute(project.track, changedIn)

      return phase && changed
        ? [
            {
              id: `mark-${mark.id}`,
              kind: "mark",
              what: `Check ${phaseCode(phase)}: ${phaseCode(changed)} changed`,
              path: markPath(project.id, mark),
              text: mark.comment ?? undefined,
              project: shownProject(project),
              from: by.asker ?? by.approver ?? by.reopener ?? undefined,
              since: mark.askedAgainAt ?? mark.markedAt,
            },
          ]
        : []
    })
}
