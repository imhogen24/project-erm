import type { InboxRow } from "@/lib/inbox"
import { phaseCode } from "@/lib/phase-changes"
import { phasePath, thesisPath, toolPath } from "@/lib/project-paths"
import { phaseOfRoute } from "@/lib/project-routes"
import { DOE_PLAN } from "@/lib/tool-id"
import { waitingRowsOf } from "@/server/phases/read-reviews"
import { targetDatesOf } from "@/server/projects/calendar-rows"

import { idsOf, shownProject, type InboxPerson } from "./inbox-person"

// What waits for a supervisor in the boxes of /reviews, by the very same reads, so the
// two never differ.
export async function waitingReviews({
  database,
  projects,
  confirms,
}: InboxPerson): Promise<InboxRow[]> {
  const supervised = idsOf(
    projects.filter(({ roles }) => roles.includes("SUP"))
  )

  if (supervised.length === 0) {
    return []
  }

  const [{ phases, changes, marks, plans, theses }, dates] = await Promise.all([
    waitingRowsOf(database, confirms, supervised),
    targetDatesOf(database, supervised),
  ])

  // The route is fixed from the first submission on.
  const phaseOf = ({
    project,
    workbook,
  }: (typeof phases | typeof marks)[number]) =>
    phaseOfRoute(project.track, workbook)!

  return [
    ...phases.map((row): InboxRow => {
      const phase = phaseOf(row)

      return {
        id: `submission-${row.id}`,
        kind: "phase",
        what: `${phaseCode(phase)} is ready for review`,
        path: phasePath(row.project.id, phase.workbook),
        project: shownProject(row.project),
        from: row.submittedBy,
        since: row.submittedAt,
        due: dates.get(row.project.id)?.get(phase.number),
      }
    }),
    ...changes.map((row): InboxRow => ({
      id: `change-${row.id}`,
      kind: "change_request",
      what: `Decide a change to ${phaseCode(phaseOfRoute(row.project.track, row.workbook)!)}`,
      path: phasePath(row.project.id, row.workbook),
      text: row.reason,
      project: shownProject(row.project),
      from: row.askedBy,
      since: row.askedAt,
    })),
    ...marks.map((row): InboxRow => ({
      id: `checked-${row.id}`,
      kind: "checked_mark",
      what: `Look at the check of ${phaseCode(phaseOf(row))}`,
      path: phasePath(row.project.id, row.workbook),
      // Only answered ones are read, and the database refuses one without its time.
      text: row.answer!,
      project: shownProject(row.project),
      from: row.answeredBy,
      since: row.answeredAt!,
    })),
    ...plans.map((row): InboxRow => ({
      id: `plan-${row.id}`,
      kind: "test_plan",
      what: "Review the test plan",
      path: toolPath(row.project.id, DOE_PLAN),
      project: shownProject(row.project),
      from: row.askedBy,
      since: row.askedAt,
    })),
    ...theses.map((row): InboxRow => ({
      id: `thesis-${row.project.id}`,
      kind: "thesis",
      what: "Review the thesis",
      path: thesisPath(row.project.id),
      text: [...row.chapters, ...row.answers].join(", "),
      project: shownProject(row.project),
      since: row.since,
    })),
  ]
}
