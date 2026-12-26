import type { Transaction } from "@imhogen/engine/audit"
import { notify } from "@imhogen/engine/notifications/notifications"
import { asc, eq } from "drizzle-orm"

import {
  people,
  personCompanyRoles,
  projects,
  type SupervisorRequest,
} from "@/db/schema"
import { inboxOf } from "@/lib/email-address"
import { SUPERVISORS_PATH, TEAMS_PATH } from "@/lib/groups"
import { teamPath } from "@/lib/project-paths"
import { imhogenReasonNames } from "@/lib/supervisor-requests"
import { linkTo, type QueuedEmail } from "@/server/email/queued-email"
import {
  supervisorDecided,
  supervisorDecidedTitle,
} from "@/server/email/templates/supervisor-decided"
import {
  supervisorReminder,
  supervisorReminderTitle,
} from "@/server/email/templates/supervisor-reminder"
import { supervisorToConfirm } from "@/server/email/templates/supervisor-to-confirm"
import { leaderOf } from "@/server/projects/project-people"

import { contactsOf, contactsWhoMayDecide } from "./group-contacts"
import { teamOf } from "./team"

export type Recipient = {
  // Names the person in the email's key: a contact may have no account.
  key: string
  name: string
  email: string
  personId: string | null
}

async function namesOf(transaction: Transaction, request: SupervisorRequest) {
  const [project] = await transaction
    .select({ name: projects.name })
    .from(projects)
    .where(eq(projects.id, request.projectId))

  const [asker] = await transaction
    .select({ id: people.id, name: people.name, email: people.email })
    .from(people)
    .where(eq(people.id, request.askedBy))

  return { project: project!.name, asker: asker! }
}

export async function imhogenStaff(
  transaction: Transaction
): Promise<Recipient[]> {
  const staff = await transaction
    .select({ id: people.id, name: people.name, email: people.email })
    .from(personCompanyRoles)
    .innerJoin(people, eq(people.id, personCompanyRoles.personId))
    .where(eq(personCompanyRoles.role, "IMHOGEN"))
    .orderBy(asc(people.email))

  return staff.map(({ id, name, email }) => ({
    key: id,
    name,
    email,
    personId: id,
  }))
}

export async function contactsToTell(
  transaction: Transaction,
  { groupId, projectId, supervisorEmail }: SupervisorRequest
): Promise<Recipient[]> {
  if (!groupId) {
    return []
  }

  const contacts = contactsWhoMayDecide(
    await contactsOf(transaction, groupId),
    await teamOf(transaction, projectId),
    supervisorEmail
  )

  return contacts.map(({ id, ...contact }) => ({ key: id, ...contact }))
}

export const accountsOf = (recipients: readonly Recipient[]) =>
  recipients.flatMap(({ personId }) => personId ?? [])

// Tells whoever a waiting request now waits for: the contacts who may decide
// it, or every one of IMHOGEN's staff with the reason it came to them.
export async function tellDeciders(
  transaction: Transaction,
  request: SupervisorRequest
): Promise<QueuedEmail[]> {
  const reason = request.imhogenReason
    ? imhogenReasonNames[request.imhogenReason]
    : undefined

  const recipients = reason
    ? await imhogenStaff(transaction)
    : await contactsToTell(transaction, request)

  const { project, asker } = await namesOf(transaction, request)

  await notify(transaction, {
    personIds: accountsOf(recipients),
    kind: "supervisor_to_confirm",
    title: `Confirm a supervisor for ${project}`,
    text: reason,
    projectId: request.projectId,
    path: SUPERVISORS_PATH,
  })

  const event = reason ? "with-imhogen" : "with-contact"

  return recipients.map(({ key, name, email }) => ({
    to: email,
    kind: "supervisor_to_confirm",
    key: `supervisor-${request.id}-${event}-${key}`,
    projectId: request.projectId,
    write: () =>
      supervisorToConfirm({
        name,
        project,
        askedBy: asker.name,
        supervisor: {
          name: request.supervisorName,
          email: request.supervisorEmail,
        },
        reason,
        link: linkTo(SUPERVISORS_PATH),
      }),
  }))
}

// Reminds the contacts who may decide a waiting request, by its count of
// reminders, which the caller has just set. One with no account gets only the
// email.
export async function remindContacts(
  transaction: Transaction,
  request: SupervisorRequest,
  days: number
): Promise<QueuedEmail[]> {
  const recipients = await contactsToTell(transaction, request)
  const { project, asker } = await namesOf(transaction, request)

  await notify(transaction, {
    personIds: accountsOf(recipients),
    kind: "supervisor_reminder",
    title: supervisorReminderTitle(project),
    text: `${request.supervisorName} has waited ${days} working days`,
    projectId: request.projectId,
    path: SUPERVISORS_PATH,
  })

  return recipients.map(({ key, name, email }) => ({
    to: email,
    kind: "supervisor_reminder",
    key: `supervisor-${request.id}-reminder-${request.remindersSent}-${key}`,
    projectId: request.projectId,
    write: () =>
      supervisorReminder({
        name,
        project,
        askedBy: asker.name,
        supervisor: {
          name: request.supervisorName,
          email: request.supervisorEmail,
        },
        days,
        link: linkTo(SUPERVISORS_PATH),
      }),
  }))
}

// Tells the project's leader of now that the request was confirmed or refused,
// and IMHOGEN's staff too when `alsoStaff` is set. With `isToChoose` another
// supervisor must be chosen, so the contacts who may do it are told as well, and
// Teams opens for them and for the staff.
export async function tellDecided(
  transaction: Transaction,
  request: SupervisorRequest,
  {
    alsoStaff = false,
    isToChoose = false,
  }: { alsoStaff?: boolean; isToChoose?: boolean } = {}
): Promise<QueuedEmail[]> {
  const { project } = await namesOf(transaction, request)
  const reason = request.reason ?? undefined

  const title = supervisorDecidedTitle({
    supervisor: request.supervisorName,
    project,
    reason,
  })

  const tell = async (recipients: Recipient[], path: string) => {
    await notify(transaction, {
      personIds: accountsOf(recipients),
      kind: "supervisor_decided",
      title,
      text: reason,
      projectId: request.projectId,
      path,
    })

    return recipients.map(({ key, name, email }) => ({
      to: email,
      kind: "supervisor_decided",
      key: `supervisor-${request.id}-${request.status}-${key}`,
      projectId: request.projectId,
      write: () =>
        supervisorDecided({
          name,
          project,
          supervisor: request.supervisorName,
          reason,
          link: linkTo(path),
        }),
    }))
  }

  const leader = await leaderOf(transaction, request.projectId)

  const emails = leader
    ? await tell(
        [
          {
            key: leader.id,
            name: leader.name,
            email: leader.email,
            personId: leader.id,
          },
        ],
        teamPath(request.projectId)
      )
    : []

  const staff = alsoStaff ? await imhogenStaff(transaction) : []

  // A contact who is staff too hears it once.
  const contacts = isToChoose
    ? (await contactsToTell(transaction, request)).filter(
        ({ email }) =>
          !staff.some((each) => inboxOf(each.email) === inboxOf(email))
      )
    : []

  return [
    ...emails,
    ...(await tell(
      [...staff, ...contacts],
      isToChoose ? TEAMS_PATH : SUPERVISORS_PATH
    )),
  ]
}
