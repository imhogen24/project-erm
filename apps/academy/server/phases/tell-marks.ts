import type { Transaction } from "@imhogen/engine/audit"
import { and, eq, isNull } from "drizzle-orm"

import { notifications, type PhaseMark } from "@/db/schema"
import { phaseCode } from "@/lib/phase-changes"
import { markPath, phasePath } from "@/lib/project-paths"
import type { Phase } from "@/lib/project-routes"
import {
  personOf,
  studentsOn,
  supervisorOn,
} from "@/server/projects/project-people"
import { tellPeople } from "@/server/projects/tell-people"
import type { InProject } from "@/server/projects/with-project"

import type { Marked } from "./open-next"

type By = Pick<InProject, "transaction" | "actor" | "project">

const about = ({ transaction, actor, project }: By) => ({
  transaction,
  actor,
  projectId: project.id,
})

// The team and the supervisor hear of each phase that was marked, the supervisor
// although their approval did it: they did not see that it would. A phase that opens
// again with marks from while it was skipped is told of then.
export async function tellMarked(
  by: By,
  marked: readonly Marked[]
): Promise<void> {
  const { transaction, project } = by
  const supervisor = await supervisorOn(transaction, project.id)

  const to = [
    ...(await studentsOn(transaction, project.id)),
    ...(supervisor ? [supervisor] : []),
  ]

  for (const { phase, changed } of marked) {
    await tellPeople(about(by), {
      to,
      kind: "phase_marked",
      title: `${phaseCode(phase)} used data that changed in ${phaseCode(changed)}`,
      text: project.name,
      path: phasePath(project.id, phase.workbook),
      actorToo: true,
    })
  }
}

// The supervisor hears of an answer that waits for them.
export async function tellAnswered(
  by: By,
  { phase, mark, answer }: { phase: Phase; mark: PhaseMark; answer: string }
): Promise<void> {
  const { transaction, actor, project } = by
  const supervisor = await supervisorOn(transaction, project.id)
  const { name } = await personOf(transaction, actor)

  await tellPeople(about(by), {
    to: supervisor ? [supervisor] : [],
    kind: "phase_mark_answered",
    title: `${name} checked ${phaseCode(phase)} of ${project.name} after a change`,
    text: answer,
    path: markPath(project.id, mark),
  })
}

export async function tellAskedAgain(
  by: By,
  { phase, comment }: { phase: Phase; comment: string }
): Promise<void> {
  const { transaction, project } = by

  await tellPeople(about(by), {
    to: await studentsOn(transaction, project.id),
    kind: "phase_mark_asked_again",
    title: `Check ${phaseCode(phase)} of ${project.name} again`,
    text: comment,
    path: phasePath(project.id, phase.workbook),
  })
}

export async function tellAgreed(by: By, phase: Phase): Promise<void> {
  const { transaction, project } = by

  await tellPeople(about(by), {
    to: await studentsOn(transaction, project.id),
    kind: "phase_mark_agreed",
    title: `${phaseCode(phase)} still holds after the change`,
    text: project.name,
    path: phasePath(project.id, phase.workbook),
  })
}

// Marks the supervisor's bell line about the answer to this mark read, as it no longer
// waits. Its address names the mark, so the line about another one stays.
export async function clearAnswered(
  transaction: Transaction,
  mark: Pick<PhaseMark, "id" | "projectId" | "workbook">
): Promise<void> {
  await transaction
    .update(notifications)
    .set({ readAt: new Date() })
    .where(
      and(
        eq(notifications.projectId, mark.projectId),
        eq(notifications.kind, "phase_mark_answered"),
        eq(notifications.path, markPath(mark.projectId, mark)),
        isNull(notifications.readAt)
      )
    )
}
