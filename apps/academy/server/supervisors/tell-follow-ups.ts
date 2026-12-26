import type {
  ProjectInvitation,
  SupervisorReplacement,
  SupervisorRequest,
} from "@/db/schema"
import { SUPERVISORS_PATH } from "@/lib/groups"
import { phaseCode } from "@/lib/phase-changes"
import { INVITATIONS_PATH, phasePath, teamPath } from "@/lib/project-paths"
import { lastChosenText } from "@/lib/replacement-fields"
import { imhogenReasonNames } from "@/lib/supervisor-requests"
import { linkTo, type QueuedEmail } from "@/server/email/queued-email"
import { invitationReminder } from "@/server/email/templates/invitation-reminder"
import { phaseReminder } from "@/server/email/templates/phase-reminder"
import { replacementMoved } from "@/server/email/templates/replacement-moved"
import { replacementReminder } from "@/server/email/templates/replacement-reminder"
import { replacementUnanswered } from "@/server/email/templates/replacement-unanswered"
import { supervisorSilent } from "@/server/email/templates/supervisor-silent"
import { answerAt } from "@/server/projects/invitation-rules"
import {
  leaderOf,
  personOf,
  studentsOn,
  type ProjectPerson,
} from "@/server/projects/project-people"
import { emailAbout, tellPeople } from "@/server/projects/tell-people"
import type { InChange } from "@/server/projects/with-project"

import type { PhaseWait } from "./phase-waits"
import { waitOf } from "./replacements"
import { accountsOf, type Recipient } from "./tell"
import { decidersOf, type Asked } from "./tell-replacement-asked"

// Who hears from the hourly job, and how (follow-up-waits.ts). Nothing here takes
// what somebody typed under What happened or Why. Every function returns the emails
// to send once the change is saved.

const about = ({ transaction, actor, project }: InChange) => ({
  transaction,
  actor,
  projectId: project.id,
})

const waitedFor = (days: number) => `has waited ${days} working days`

const phaseTitle = ({ project }: InChange, wait: PhaseWait) =>
  `${phaseCode({ number: wait.phase })} of ${project.name} ${waitedFor(wait.days)}`

type Phase = {
  wait: PhaseWait
  // The confirmed request of the supervisor it waits for.
  request: SupervisorRequest
  // After how many working days this one goes.
  afterDays: number
}

const phaseKey = ({ wait, request, afterDays }: Phase) =>
  `${wait.submissionId}-${request.id}-${afterDays}`

// The supervisor hears that a phase waits for them.
export async function remindSupervisor(
  inside: InChange,
  phase: Phase & { supervisor: ProjectPerson }
): Promise<QueuedEmail[]> {
  const { project } = inside
  const { supervisor, wait } = phase
  const title = phaseTitle(inside, wait)
  const path = phasePath(project.id, wait.workbook)

  await tellPeople(about(inside), {
    to: [supervisor],
    kind: "phase_reminder",
    title,
    path,
  })

  return [
    emailAbout(project.id, supervisor, "phase_reminder", phaseKey(phase), () =>
      phaseReminder({ name: supervisor.name, title, link: linkTo(path) })
    ),
  ]
}

// Every student hears that the team may ask for a replacement, and the leader by
// email too.
export async function tellSilent(
  inside: InChange,
  phase: Phase
): Promise<QueuedEmail[]> {
  const { transaction, project } = inside
  const title = phaseTitle(inside, phase.wait)
  const path = teamPath(project.id)

  await tellPeople(about(inside), {
    to: await studentsOn(transaction, project.id),
    kind: "supervisor_silent",
    title,
    text: "You can ask for a replacement of the supervisor",
    path,
  })

  const leader = await leaderOf(transaction, project.id)

  return leader
    ? [
        emailAbout(
          project.id,
          leader,
          "supervisor_silent",
          phaseKey(phase),
          () =>
            supervisorSilent({ name: leader.name, title, link: linkTo(path) })
        ),
      ]
    : []
}

// Whoever decides about a replacement hears in the bell and by email, which both open
// the waiting list.
async function tellThem(
  inside: InChange,
  recipients: Recipient[],
  {
    kind,
    title,
    text,
    // What the email's key holds beside the event and the person.
    key,
    write,
  }: {
    kind:
      "replacement_reminder" | "replacement_moved" | "replacement_unanswered"
    title: string
    text: string
    key: string
    write: (to: {
      name: string
      link: string
    }) => ReturnType<QueuedEmail["write"]>
  }
): Promise<QueuedEmail[]> {
  const { project } = inside

  await tellPeople(about(inside), {
    to: accountsOf(recipients).map((id) => ({ id })),
    kind,
    title,
    text,
    path: SUPERVISORS_PATH,
  })

  return recipients.map((recipient) => ({
    to: recipient.email,
    kind,
    key: `${kind}-${key}-${recipient.key}`,
    projectId: project.id,
    write: () =>
      write({ name: recipient.name, link: linkTo(SUPERVISORS_PATH) }),
  }))
}

const whyWithImhogen = ({ imhogenReason }: SupervisorReplacement) =>
  imhogenReason ? imhogenReasonNames[imhogenReason] : undefined

// The contacts who may decide are reminded of a replacement, by its count of
// reminders, which the caller has just set.
export async function remindOfReplacement(
  inside: InChange,
  asked: Asked,
  days: number
): Promise<QueuedEmail[]> {
  const { replacement } = asked
  const title = `Reminder: decide about another supervisor for ${inside.project.name}`

  return tellThem(inside, await decidersOf(inside, asked), {
    kind: "replacement_reminder",
    title,
    text: `It ${waitedFor(days)}`,
    key: `${waitOf(replacement)}-${replacement.remindersSent}`,
    write: (to) => replacementReminder({ ...to, title, days }),
  })
}

// IMHOGEN's staff hear that a replacement came to them, and why.
export async function tellMoved(
  inside: InChange,
  asked: Asked
): Promise<QueuedEmail[]> {
  const { replacement } = asked
  const title = `Decide about another supervisor for ${inside.project.name}`
  const whyHere = whyWithImhogen(replacement)!

  return tellThem(inside, await decidersOf(inside, asked), {
    kind: "replacement_moved",
    title,
    text: whyHere,
    key: waitOf(replacement),
    write: (to) => replacementMoved({ ...to, title, whyHere }),
  })
}

type Invited = Asked & { invitation: ProjectInvitation }

// Whoever decides hears that the chosen person did not answer: the contacts, or
// IMHOGEN's staff with why it is with them.
export async function tellUnanswered(
  inside: InChange,
  { invitation, ...asked }: Invited
): Promise<QueuedEmail[]> {
  const whyHere = whyWithImhogen(asked.replacement)

  const title = `${lastChosenText({
    kind: "unanswered",
    name: asked.request.supervisorName,
  })} about ${inside.project.name}`

  return tellThem(inside, await decidersOf(inside, asked), {
    kind: "replacement_unanswered",
    title,
    text: whyHere ? `Choose someone else. ${whyHere}` : "Choose someone else",
    key: invitation.id,
    write: (to) => replacementUnanswered({ ...to, title, whyHere }),
  })
}

// The chosen person is reminded of their invitation: by email, and in the bell when
// they have an account.
export async function remindChosen(
  inside: InChange,
  { invitation, replacement }: Omit<Invited, "request">,
  days: number
): Promise<QueuedEmail[]> {
  const { transaction, project } = inside
  const { account, link } = await answerAt(transaction, invitation)
  const { name: invitedBy } = await personOf(transaction, invitation.invitedBy)
  const title = `Reminder: you are invited to supervise ${project.name}`

  await tellPeople(about(inside), {
    to: account ? [{ id: account }] : [],
    kind: "invitation_reminder",
    title,
    text: `The invitation ${waitedFor(days)}`,
    path: INVITATIONS_PATH,
  })

  return [
    {
      to: invitation.email,
      kind: "invitation_reminder",
      key: `invitation_reminder-${invitation.id}-${replacement.remindersSent}`,
      projectId: project.id,
      write: () =>
        invitationReminder({
          name: invitation.name,
          title,
          project: project.name,
          invitedBy,
          days,
          isNew: account === undefined,
          link,
        }),
    },
  ]
}
