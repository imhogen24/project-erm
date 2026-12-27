import { and, desc, eq, inArray } from "drizzle-orm"

import { people, phaseChangeRequests, phaseSubmissions } from "@/db/schema"
import type { InboxRow } from "@/lib/inbox"
import { phaseCode } from "@/lib/phase-changes"
import { phasePath } from "@/lib/project-paths"
import { phaseOfRoute } from "@/lib/project-routes"
import { phaseStatesOf } from "@/server/phases/phase-states"
import { targetDatesOf } from "@/server/projects/calendar-rows"

import { idsOf, shownProject, type InboxPerson } from "./inbox-person"

// The phases a student's team must work on again: those that were sent back, and those
// open for a change. A phase shows one state at a time, so it is never both.
export async function returnedPhases({
  database,
  projects,
}: InboxPerson): Promise<InboxRow[]> {
  const mine = projects.filter(({ isStudent }) => isStudent)

  const waiting = (await phaseStatesOf(database, idsOf(mine))).filter(
    ({ state }) => state === "sent_back" || state === "open_for_change"
  )

  if (waiting.length === 0) {
    return []
  }

  const ids = [...new Set(waiting.map(({ projectId }) => projectId))]

  const [sentBack, reopened, dates] = await Promise.all([
    database
      .select({
        projectId: phaseSubmissions.projectId,
        workbook: phaseSubmissions.workbook,
        text: phaseSubmissions.comment,
        from: people.name,
        at: phaseSubmissions.decidedAt,
      })
      .from(phaseSubmissions)
      .innerJoin(people, eq(people.id, phaseSubmissions.decidedBy))
      .where(
        and(
          inArray(phaseSubmissions.projectId, ids),
          eq(phaseSubmissions.decision, "sent_back")
        )
      )
      .orderBy(desc(phaseSubmissions.submittedAt), desc(phaseSubmissions.id)),
    database
      .select({
        projectId: phaseChangeRequests.projectId,
        workbook: phaseChangeRequests.workbook,
        text: phaseChangeRequests.reason,
        from: people.name,
        at: phaseChangeRequests.decidedAt,
      })
      .from(phaseChangeRequests)
      .innerJoin(people, eq(people.id, phaseChangeRequests.decidedBy))
      .where(
        and(
          inArray(phaseChangeRequests.projectId, ids),
          eq(phaseChangeRequests.status, "approved")
        )
      ),
    targetDatesOf(database, ids),
  ])

  return waiting.flatMap(({ projectId, workbook, state }): InboxRow[] => {
    const isSentBack = state === "sent_back"
    const project = mine.find(({ id }) => id === projectId)!
    const phase = phaseOfRoute(project.track, workbook)

    // The last one of a phase is the first here.
    const last = (isSentBack ? sentBack : reopened).find(
      (each) => each.projectId === projectId && each.workbook === workbook
    )

    if (!phase || !last?.at) {
      return []
    }

    const code = phaseCode(phase)

    return [
      {
        id: `phase-${projectId}-${workbook}`,
        kind: isSentBack ? "sent_back" : "open_for_change",
        what: isSentBack
          ? `${code} was sent back`
          : `${code} is open for a change`,
        path: phasePath(projectId, workbook),
        text: last.text ?? undefined,
        project: shownProject(project),
        from: last.from,
        since: last.at,
        due: isSentBack ? dates.get(projectId)?.get(phase.number) : undefined,
      },
    ]
  })
}
