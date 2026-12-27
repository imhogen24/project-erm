import { and, eq, inArray } from "drizzle-orm"

import { meetingMinutes, people } from "@/db/schema"
import type { InboxRow } from "@/lib/inbox"
import {
  isOpenStatus,
  standingOf,
  whyNotApprove,
  whyNotStatus,
} from "@/lib/minutes/steps"
import { minutesPath } from "@/lib/project-paths"
import { isShown } from "@/server/minutes/access"
import { finishedItemsOf } from "@/server/minutes/finished-items"

import {
  doerOn,
  idsOf,
  nowOf,
  shownProject,
  type InboxPerson,
} from "./inbox-person"

// The reviews and defenses that are final and wait for their supervisor's word.
export async function minutesToApprove({
  database,
  actor,
  projects,
}: InboxPerson): Promise<InboxRow[]> {
  const supervised = projects.filter(({ supervises }) => supervises)

  if (supervised.length === 0) {
    return []
  }

  const rows = await database
    .select({
      id: meetingMinutes.id,
      projectId: meetingMinutes.projectId,
      workbook: meetingMinutes.workbook,
      form: meetingMinutes.form,
      state: meetingMinutes.state,
      title: meetingMinutes.title,
      finalizedAt: meetingMinutes.finalizedAt,
      from: people.name,
    })
    .from(meetingMinutes)
    .innerJoin(people, eq(people.id, meetingMinutes.finalizedBy))
    .where(
      and(
        inArray(meetingMinutes.projectId, idsOf(supervised)),
        eq(meetingMinutes.state, "finalized")
      )
    )

  return rows.flatMap(({ from, ...minutes }): InboxRow[] => {
    const project = supervised.find(({ id }) => id === minutes.projectId)!

    const stop = whyNotApprove(
      { ...minutes, standing: standingOf(nowOf(project), minutes.workbook) },
      doerOn(project, actor)
    )

    return isShown(project.phases, minutes) && !stop && minutes.finalizedAt
      ? [
          {
            id: `minutes-${minutes.id}`,
            kind: "minutes",
            what: `Approve minutes: ${minutes.title}`,
            path: minutesPath(project.id, minutes.id),
            project: shownProject(project),
            from,
            since: minutes.finalizedAt,
          },
        ]
      : []
  })
}

// The tasks and parked topics of finished minutes with the person's name, while they
// may still change the status.
export async function meetingTasks({
  database,
  actor,
  projects,
}: InboxPerson): Promise<InboxRow[]> {
  const theirs = projects.filter(
    ({ isStudent, supervises }) => isStudent || supervises
  )

  const items = await finishedItemsOf(database, idsOf(theirs), {
    personId: actor,
  })

  return items.flatMap(({ minutes, status, ...item }): InboxRow[] => {
    const project = theirs.find(({ id }) => id === minutes.projectId)!

    const stop = whyNotStatus(
      {
        state: minutes.state,
        standing: standingOf(nowOf(project), minutes.workbook),
        personId: item.personId,
      },
      doerOn(project, actor)
    )

    // A decision has no status.
    if (
      status === null ||
      !isOpenStatus(status) ||
      stop ||
      !minutes.finalizedAt
    ) {
      return []
    }

    return [
      {
        id: `task-${minutes.id}-${item.id}`,
        kind: "task",
        what: item.statement,
        path: minutesPath(project.id, minutes.id),
        text: [
          item.id,
          minutes.title,
          ...(item.priority === "High" ? ["High priority"] : []),
        ].join(" · "),
        project: shownProject(project),
        from: minutes.noteTaker ?? undefined,
        since: minutes.finalizedAt,
        due: item.date ?? undefined,
        action: {
          type: "status",
          projectId: project.id,
          minutesId: minutes.id,
          rowId: item.id,
          status,
        },
      },
    ]
  })
}
