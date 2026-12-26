import type { Transaction } from "@imhogen/engine/audit"
import type { ActionContext } from "@imhogen/engine/context"
import type { EmailEntry } from "@imhogen/engine/email"
import { notify } from "@imhogen/engine/notifications/notifications"
import { asc, eq } from "drizzle-orm"

import {
  people,
  personCompanyRoles,
  projects,
  type SupervisorRequest,
} from "@/db/schema"
import { env } from "@/env"
import { imhogenReasonNames } from "@/lib/supervisor-reasons"
import { sendEmail } from "@/server/email/email"
import type { RenderedEmail } from "@/server/email/templates/html"
import {
  supervisorDecided,
  supervisorDecidedTitle,
} from "@/server/email/templates/supervisor-decided"
import {
  supervisorReminder,
  supervisorReminderTitle,
} from "@/server/email/templates/supervisor-reminder"
import { supervisorToConfirm } from "@/server/email/templates/supervisor-to-confirm"

import { contactsOf, contactsWhoMayDecide } from "./group-contacts"
import { teamOf } from "./team"

// The waiting list, for contacts and IMHOGEN's staff. A later issue builds it.
export const SUPERVISORS_PATH = "/supervisors"

const STUDENT_PATH = "/"

type Recipient = {
  // Names the person in the email's key: a contact may have no account.
  key: string
  name: string
  email: string
  personId: string | null
}

// An email to send once the change it is about is saved. Its key is made from
// what it is about, the event and the person, so a repeat never sends twice.
export type SupervisorEmail = EmailEntry & { write: () => RenderedEmail }

export const linkTo = (path: string) =>
  `${env.BETTER_AUTH_URL.replace(/\/+$/, "")}${path}`

// Sends the emails after the change is saved. A failed one never undoes the
// change: sendEmail logs a failed send, and what stops it before that leaves no
// row, so it is logged here. The error may quote the address, so only the
// email's key is kept, which is made of ids.
export async function sendSupervisorEmails(
  { database, transport }: Pick<ActionContext, "database" | "transport">,
  emails: readonly SupervisorEmail[]
): Promise<void> {
  for (const { write, ...entry } of emails) {
    try {
      await sendEmail(database, entry, write, transport)
    } catch {
      console.error(`Email ${entry.kind} was not sent: ${entry.key}`)
    }
  }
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

async function imhogenStaff(transaction: Transaction): Promise<Recipient[]> {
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

async function contactsToTell(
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

const accountsOf = (recipients: readonly Recipient[]) =>
  recipients.flatMap(({ personId }) => personId ?? [])

// Tells whoever a waiting request now waits for: the contacts who may decide
// it, or every one of IMHOGEN's staff with the reason it came to them.
export async function tellDeciders(
  transaction: Transaction,
  request: SupervisorRequest
): Promise<SupervisorEmail[]> {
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
): Promise<SupervisorEmail[]> {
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

// Tells the student who asked that the request was confirmed or refused, and
// IMHOGEN's staff too when `alsoStaff` is set.
export async function tellDecided(
  transaction: Transaction,
  request: SupervisorRequest,
  { alsoStaff = false }: { alsoStaff?: boolean } = {}
): Promise<SupervisorEmail[]> {
  const { project, asker } = await namesOf(transaction, request)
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

  const { id, name, email } = asker

  const emails = await tell(
    [{ key: id, name, email, personId: id }],
    STUDENT_PATH
  )

  return alsoStaff
    ? [
        ...emails,
        ...(await tell(await imhogenStaff(transaction), SUPERVISORS_PATH)),
      ]
    : emails
}
