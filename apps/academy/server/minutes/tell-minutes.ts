import type { Transaction } from "@imhogen/engine/audit"
import { and, eq, isNull } from "drizzle-orm"

import {
  notifications,
  type MeetingMinutes,
  type MinutesItem,
  type NotificationKind,
} from "@/db/schema"
import { isOpenStatus, needsApproval } from "@/lib/minutes/steps"
import { minutesPath } from "@/lib/project-paths"
import { tellPeople } from "@/server/projects/tell-people"

import type { InFinal } from "./change-final"
import type { MinutesPeople, MinutesPerson } from "./minutes-people"

// Who hears of finished minutes, in the bell only.

type Told = Pick<InFinal, "transaction" | "actor" | "project"> & {
  minutes: Pick<MeetingMinutes, "id" | "form" | "title">
  people: MinutesPeople
}

const tell = (
  { transaction, actor, project, minutes }: Told,
  to: readonly MinutesPerson[],
  kind: NotificationKind,
  title: string
) =>
  tellPeople(
    { transaction, actor, projectId: project.id },
    {
      to,
      kind,
      title,
      text: project.name,
      path: minutesPath(project.id, minutes.id),
    }
  )

const studentsAndSupervisor = ({ students, supervisor }: MinutesPeople) => [
  ...students,
  ...(supervisor && students.every(({ id }) => id !== supervisor.id)
    ? [supervisor]
    : []),
]

// Each person gets one line, the first that fits them.
export async function tellFinal(told: Told, items: readonly MinutesItem[]) {
  const { minutes, people, actor } = told
  const { title } = minutes
  const met = new Set([actor])

  const first = (all: readonly MinutesPerson[]) => {
    const left = all.filter(({ id }) => !met.has(id))

    left.forEach(({ id }) => met.add(id))

    return left
  }

  if (needsApproval(minutes.form) && people.confirmed) {
    await tell(
      told,
      first([people.confirmed]),
      "minutes_to_approve",
      `Minutes wait for your approval: ${title}`
    )
  }

  const tasksOf = ({ id }: MinutesPerson) =>
    items.filter(
      ({ kind, personId, status }) =>
        kind === "task" && personId === id && isOpenStatus(status)
    ).length

  for (const person of first(
    people.everyone.filter((each) => tasksOf(each) > 0)
  )) {
    const count = tasksOf(person)

    await tell(
      told,
      [person],
      "minutes_tasks",
      `${count} ${count === 1 ? "task" : "tasks"} for you in ${title}`
    )
  }

  await tell(
    told,
    first(studentsAndSupervisor(people)),
    "minutes_final",
    `Minutes are final: ${title}`
  )
}

export const tellApproved = (told: Told) =>
  tell(
    told,
    told.people.students,
    "minutes_approved",
    `Minutes approved: ${told.minutes.title}`
  )

export const tellCorrected = (told: Told) =>
  tell(
    told,
    studentsAndSupervisor(told.people),
    "minutes_corrected",
    `Correction to ${told.minutes.title}`
  )

// The bell line that waited for the approval is read, whoever it was sent to.
export async function clearToApprove(
  transaction: Transaction,
  projectId: string,
  minutesId: string
) {
  await transaction
    .update(notifications)
    .set({ readAt: new Date() })
    .where(
      and(
        eq(notifications.projectId, projectId),
        eq(notifications.kind, "minutes_to_approve"),
        eq(notifications.path, minutesPath(projectId, minutesId)),
        isNull(notifications.readAt)
      )
    )
}
