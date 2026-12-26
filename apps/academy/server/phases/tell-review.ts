import type { Transaction } from "@imhogen/engine/audit"
import { and, eq, isNull } from "drizzle-orm"

import { notifications, type PhaseSubmission } from "@/db/schema"
import type { Workbook } from "@/db/workbook-list"
import { phasePath } from "@/lib/project-paths"
import type { Phase } from "@/lib/project-routes"
import { linkTo, type QueuedEmail } from "@/server/email/queued-email"
import { phaseApproved } from "@/server/email/templates/phase-approved"
import { phaseSentBack } from "@/server/email/templates/phase-sent-back"
import { phaseSubmitted } from "@/server/email/templates/phase-submitted"
import {
  leaderOf,
  personOf,
  studentsOn,
  type ProjectPerson,
} from "@/server/projects/project-people"
import { emailAbout, tellPeople } from "@/server/projects/tell-people"
import type { InProject } from "@/server/projects/with-project"

type Told = { phase: Phase; submission: PhaseSubmission }

const about = ({ transaction, actor, project }: InProject) => ({
  transaction,
  actor,
  projectId: project.id,
})

// "P1".
const shortName = ({ number }: Phase) => `P${number}`

// Marks the bell lines about a phase's submission read: it no longer waits.
// Without a workbook, those of every phase, for a project that closes.
export async function clearSubmitted(
  transaction: Transaction,
  { projectId, workbook }: { projectId: string; workbook?: Workbook }
): Promise<void> {
  await transaction
    .update(notifications)
    .set({ readAt: new Date() })
    .where(
      and(
        eq(notifications.projectId, projectId),
        eq(notifications.kind, "phase_submitted"),
        workbook && eq(notifications.path, phasePath(projectId, workbook)),
        isNull(notifications.readAt)
      )
    )
}

// The supervisor hears of a submission in the bell and by email. Every function
// here returns the emails to send once the change is saved.
export async function tellSubmitted(
  inside: InProject,
  { phase, submission, supervisor }: Told & { supervisor: ProjectPerson }
): Promise<QueuedEmail[]> {
  const { transaction, actor, project } = inside
  const path = phasePath(project.id, phase.workbook)
  const title = `${shortName(phase)} of ${project.name} waits for your review`
  const { name: submittedBy } = await personOf(transaction, actor)

  await tellPeople(about(inside), {
    to: [supervisor],
    kind: "phase_submitted",
    title,
    text: `Submitted by ${submittedBy}`,
    path,
  })

  return [
    emailAbout(project.id, supervisor, "phase_submitted", submission.id, () =>
      phaseSubmitted({
        name: supervisor.name,
        title,
        submittedBy,
        link: linkTo(path),
      })
    ),
  ]
}

// Every student hears in the bell, and the leader by email too.
async function tellTeam(
  inside: InProject,
  submission: PhaseSubmission,
  {
    write,
    ...told
  }: Omit<Parameters<typeof tellPeople>[1], "to"> & {
    write: (leader: ProjectPerson) => ReturnType<typeof phaseSentBack>
  }
): Promise<QueuedEmail[]> {
  const { transaction, project } = inside
  const leader = await leaderOf(transaction, project.id)

  await tellPeople(about(inside), {
    ...told,
    to: await studentsOn(transaction, project.id),
  })

  return leader
    ? [
        emailAbout(project.id, leader, told.kind, submission.id, () =>
          write(leader)
        ),
      ]
    : []
}

export function tellSentBack(
  inside: InProject,
  { phase, submission, reason }: Told & { reason: string }
): Promise<QueuedEmail[]> {
  const { project } = inside
  const path = phasePath(project.id, phase.workbook)
  const title = `${shortName(phase)} of ${project.name} was sent back`

  return tellTeam(inside, submission, {
    kind: "phase_sent_back",
    title,
    text: reason,
    path,
    write: ({ name }) =>
      phaseSentBack({ name, title, reason, link: linkTo(path) }),
  })
}

export function tellApproved(
  inside: InProject,
  { phase, submission, next }: Told & { next?: Phase }
): Promise<QueuedEmail[]> {
  const { project } = inside
  const path = phasePath(project.id, phase.workbook)
  const opens = next && `${shortName(next)} is open`

  return tellTeam(inside, submission, {
    kind: "phase_approved",
    title: [`${shortName(phase)} is approved`, opens]
      .filter((part) => part !== undefined)
      .join(". "),
    text: project.name,
    path,
    write: ({ name }) =>
      phaseApproved({
        name,
        title: `${shortName(phase)} of ${project.name} is approved`,
        opens,
        link: linkTo(path),
      }),
  })
}
