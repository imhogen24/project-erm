import type { ActionContext } from "@imhogen/engine/context"
import type { EmailStatus } from "@imhogen/engine/db/schema"
import type { Reader } from "@imhogen/engine/permissions"
import { and, count, eq, gte, ne } from "drizzle-orm"

import type { ProjectEmailState } from "@/db/project-email-lists"
import { emailLog, people, projectEmails, type ProjectEmail } from "@/db/schema"
import {
  composedOf,
  isInTime,
  MOST_EMAILS_A_DAY,
  problemsOf,
  stateNow,
} from "@/lib/project-emails/rules"
import { emailPath } from "@/lib/project-paths"
import { sendEmail } from "@/server/email/email"
import { projectEmail } from "@/server/email/templates/project-email"
import { startOfDay } from "@/server/projects/invitation-rules"
import { studentsOn, supervisorOn } from "@/server/projects/project-people"
import { tellPeople } from "@/server/projects/tell-people"
import type { InProject } from "@/server/projects/with-project"
import { isConfirmedSupervisor } from "@/server/supervisors/confirmed-supervisor"

import { changeEmails, draftOf, emailOf, factsOf } from "./access"
import {
  emailNotFound,
  incomplete,
  isBeingSent,
  NoDraftEmailError,
  noSupervisor,
  StaleEmailError,
  tooLateToTry,
  tooManyToday,
} from "./email-errors"
import { auditEmail } from "./write-email"

// One key for one email, so however often it is tried the provider sends it once.
export const emailKey = (emailId: string) => `project-email-${emailId}`

type Inside = Pick<InProject, "transaction" | "actor" | "project">

// The project's supervisor of now, once confirmed.
export async function confirmedSupervisorOn(
  database: Reader,
  projectId: string
) {
  const supervisor = await supervisorOn(database, projectId)

  return supervisor &&
    (await isConfirmedSupervisor(database, {
      projectId,
      personId: supervisor.id,
    }))
    ? supervisor
    : undefined
}

async function assertSupervised({ transaction, project }: Inside) {
  if (!(await confirmedSupervisorOn(transaction, project.id))) {
    throw noSupervisor()
  }
}

// Refuses the 11th email a person sends in a day, over all projects. Their own row is
// held, so two sent at once are counted one after the other. Trying again keeps the time
// of the first try, so it does not count.
async function assertRoomToday({ transaction, actor }: Inside, now: Date) {
  await transaction
    .select({ id: people.id })
    .from(people)
    .where(eq(people.id, actor))
    .for("no key update")

  const [sent] = await transaction
    .select({ today: count() })
    .from(projectEmails)
    .where(
      and(
        eq(projectEmails.senderId, actor),
        gte(projectEmails.firstTriedAt, startOfDay(now))
      )
    )

  if (sent!.today >= MOST_EMAILS_A_DAY) {
    throw tooManyToday()
  }
}

// Set to Sent with its line in the audit log and in the bell, once. Whoever comes second
// changes nothing.
async function markSent(
  { transaction, actor, project }: Inside,
  { id, sentSubject, lastTriedAt }: ProjectEmail
): Promise<void> {
  const [sent] = await transaction
    .update(projectEmails)
    .set({ state: "sent", sentAt: lastTriedAt })
    .where(and(eq(projectEmails.id, id), ne(projectEmails.state, "sent")))
    .returning({ id: projectEmails.id })

  if (!sent) {
    return
  }

  await auditEmail({ transaction, actor, project }, "transitioned", [
    { field: id, says: "sent" },
  ])

  const supervisor = await confirmedSupervisorOn(transaction, project.id)

  await tellPeople(
    { transaction, actor, projectId: project.id },
    {
      to: [
        ...(await studentsOn(transaction, project.id)),
        ...(supervisor ? [supervisor] : []),
      ],
      kind: "email_sent",
      title: `Email sent: ${sentSubject}`,
      path: emailPath(project.id, id),
    }
  )
}

// What the line in the email log says became of it. One that was delivered, or came back,
// was sent too.
const outcomeOf = (status: EmailStatus): ProjectEmailState =>
  status === "failed" ? "not_sent" : status === "queued" ? "sending" : "sent"

// Hands over exactly what is stored, never inside a transaction, and keeps what came of it.
async function handOver(
  ctx: ActionContext,
  project: InProject["project"],
  email: ProjectEmail
): Promise<ProjectEmailState> {
  const { database, actor } = ctx

  const { status } = await sendEmail(
    database,
    {
      to: email.recipientEmail,
      cc: email.sentCopies!,
      kind: "project_email",
      projectId: project.id,
      key: emailKey(email.id),
    },
    () =>
      projectEmail({
        subject: email.sentSubject!,
        message: email.sentMessage!,
        senderLine: email.senderLine!,
        replyLine: email.replyLine!,
        replyTo: email.replyTo!,
      }),
    ctx.transport
  )

  const outcome = outcomeOf(status)

  if (outcome === "sent") {
    await database.transaction((transaction) =>
      markSent({ transaction, actor, project }, email)
    )
  } else if (outcome === "not_sent") {
    // Not over a newer try, which has a later time.
    await database
      .update(projectEmails)
      .set({ state: "not_sent" })
      .where(
        and(
          eq(projectEmails.id, email.id),
          eq(projectEmails.state, "sending"),
          eq(projectEmails.lastTriedAt, email.lastTriedAt!)
        )
      )
  }

  return outcome
}

// Sends a draft, once. Everything is checked and what goes out is stored with the project
// locked; only then is it handed to the provider. Answers with what became of it.
export async function sendProjectEmail({
  ctx,
  input: { projectId, emailId, expectedSavedAt },
  now = new Date(),
}: {
  ctx: ActionContext
  input: { projectId: string; emailId: string; expectedSavedAt: Date }
  now?: Date
}): Promise<ProjectEmailState> {
  const { project, email } = await changeEmails(
    { ctx, projectId, sends: true },
    async (inside) => {
      const { transaction, actor } = inside
      const draft = await draftOf(transaction, projectId, emailId)

      if (draft.savedAt.getTime() !== expectedSavedAt.getTime()) {
        throw new StaleEmailError()
      }

      const problems = problemsOf(draft)

      if (problems.length > 0) {
        throw incomplete(problems)
      }

      await assertSupervised(inside)
      await assertRoomToday(inside, now)

      const facts = await factsOf(transaction, inside)
      const out = composedOf(draft, facts)

      const [frozen] = await transaction
        .update(projectEmails)
        .set({
          state: "sending",
          recipientName: out.recipientName,
          organisation: out.organisation,
          recipientEmail: out.recipientEmail,
          sentSubject: out.subject,
          sentMessage: out.message,
          senderLine: out.senderLine,
          replyLine: out.replyLine,
          sentCopies: out.copies,
          replyTo: out.replyTo,
          senderId: actor,
          senderName: facts.senderName,
          firstTriedAt: now,
          lastTriedAt: now,
        })
        .where(eq(projectEmails.id, draft.id))
        .returning()

      return { project: inside.project, email: frozen! }
    }
  )

  return handOver(ctx, project, email)
}

// Sends one that was not sent again, exactly as it is stored and with the same key. One
// that was cut off may have gone out: the email log knows.
export async function tryEmailAgain({
  ctx,
  input: { projectId, emailId },
  now = new Date(),
}: {
  ctx: ActionContext
  input: { projectId: string; emailId: string }
  now?: Date
}): Promise<ProjectEmailState> {
  const { project, email } = await changeEmails(
    { ctx, projectId, sends: true },
    async (inside) => {
      const { transaction } = inside
      const found = await emailOf(transaction, projectId, emailId)

      if (found.state === "draft") {
        throw emailNotFound()
      }

      if (found.state === "sent") {
        throw new NoDraftEmailError()
      }

      if (stateNow(found, now) === "sending") {
        throw isBeingSent()
      }

      if (!isInTime(found, now)) {
        throw tooLateToTry()
      }

      const [line] = await transaction
        .select({ id: emailLog.id, status: emailLog.status })
        .from(emailLog)
        .where(eq(emailLog.key, emailKey(found.id)))

      if (line && outcomeOf(line.status) === "sent") {
        await markSent(inside, found)

        return { project: inside.project, email: undefined }
      }

      await assertSupervised(inside)

      // sendEmail repeats only a failed one.
      if (line?.status === "queued") {
        await transaction
          .update(emailLog)
          .set({ status: "failed", error: "Cut off", updatedAt: now })
          .where(eq(emailLog.id, line.id))
      }

      const [again] = await transaction
        .update(projectEmails)
        .set({ state: "sending", lastTriedAt: now })
        .where(eq(projectEmails.id, found.id))
        .returning()

      return { project: inside.project, email: again! }
    }
  )

  return email ? handOver(ctx, project, email) : "sent"
}
