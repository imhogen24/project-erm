import type { Transaction } from "@imhogen/engine/audit"
import { and, eq, inArray, isNull } from "drizzle-orm"

import { notifications, type PhaseSubmission } from "@/db/schema"
import type { Workbook } from "@/db/workbook-list"
import { phaseCode } from "@/lib/phase-changes"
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

type Waited = { projectId: string; workbook?: Workbook }

// Marks the bell lines about something of a phase read: it no longer waits.
// Without a workbook, those of every phase, for a project that closes.
export async function clearWaiting(
  transaction: Transaction,
  kinds: (
    | "phase_submitted"
    | "phase_reminder"
    | "phase_change_requested"
    | "phase_mark_answered"
    | "chapter_handed_over"
    | "feedback_answered"
    | "test_plan_waiting"
    | "closing_fee_asked"
  )[],
  { projectId, workbook }: Waited
): Promise<void> {
  await transaction
    .update(notifications)
    .set({ readAt: new Date() })
    .where(
      and(
        eq(notifications.projectId, projectId),
        inArray(notifications.kind, kinds),
        workbook && eq(notifications.path, phasePath(projectId, workbook)),
        isNull(notifications.readAt)
      )
    )
}

export const clearSubmitted = (transaction: Transaction, of: Waited) =>
  clearWaiting(transaction, ["phase_submitted", "phase_reminder"], of)

// The supervisor hears of a submission in the bell and by email. Every function
// here returns the emails to send once the change is saved.
export async function tellSubmitted(
  inside: InProject,
  { phase, submission, supervisor }: Told & { supervisor: ProjectPerson }
): Promise<QueuedEmail[]> {
  const { transaction, actor, project } = inside
  const path = phasePath(project.id, phase.workbook)
  const which = `${phaseCode(phase)} of ${project.name}`

  const title = submission.asksThesisOnly
    ? `${which} asks for a thesis-only pass`
    : `${which} waits for your review`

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
export async function tellTeam(
  inside: InProject,
  // What it is about, by its id, such as the submission.
  { id }: { id: string },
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
    ? [emailAbout(project.id, leader, told.kind, id, () => write(leader))]
    : []
}

export function tellSentBack(
  inside: InProject,
  { phase, submission, reason }: Told & { reason: string }
): Promise<QueuedEmail[]> {
  const { project } = inside
  const path = phasePath(project.id, phase.workbook)
  const title = `${phaseCode(phase)} of ${project.name} was sent back`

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
  {
    phase,
    submission,
    next,
    isFinal = false,
    isAgain,
    thesisOnlyReason,
    mayFeedAgain,
    marked,
  }: Told & {
    // The phase that opened with it.
    next?: Phase
    // Whether this was the last phase of the route, finishing the project.
    isFinal?: boolean
    // After an approved change.
    isAgain: boolean
    // The supervisor's, for a thesis-only pass.
    thesisOnlyReason?: string
    // Whether it ended what kept the project from feeding a linked one.
    mayFeedAgain: boolean
    // The later phases that used what the change altered.
    marked: readonly Phase[]
  }
): Promise<QueuedEmail[]> {
  const { project } = inside
  const path = phasePath(project.id, phase.workbook)
  const isThesisOnly = thesisOnlyReason !== undefined

  const approved = isThesisOnly
    ? "is approved for the thesis only"
    : isAgain
      ? "is approved again"
      : "is approved"

  const follows = [
    ...(next ? [`${phaseCode(next)} is open`] : []),
    ...(isFinal ? ["The project is finished"] : []),
    ...(mayFeedAgain ? ["This project can feed a linked project again"] : []),
  ]

  return tellTeam(inside, submission, {
    kind: isAgain && !isThesisOnly ? "phase_approved_again" : "phase_approved",
    title: [`${phaseCode(phase)} ${approved}`, ...follows].join(". "),
    text: thesisOnlyReason ?? project.name,
    path,
    write: ({ name }) =>
      phaseApproved({
        name,
        title: `${phaseCode(phase)} of ${project.name} ${approved}`,
        reason: thesisOnlyReason,
        follows,
        marked: marked.map(phaseCode),
        link: linkTo(path),
      }),
  })
}
