import { getApp } from "@imhogen/engine/app-definition"
import type { ActionContext } from "@imhogen/engine/context"
import type { EmailAttachment } from "@imhogen/engine/email"
import type { EmailStatus } from "@imhogen/engine/db/schema"
import {
  newFileStore,
  storeOf,
  type StorageName,
  type Storages,
} from "@imhogen/engine/files/storage"
import type { Reader } from "@imhogen/engine/permissions"
import { and, asc, count, eq, gte, ne } from "drizzle-orm"

import type { ProjectEmailState } from "@/db/project-email-lists"
import {
  emailLog,
  files,
  people,
  projectEmailFiles,
  projectEmails,
  type ProjectEmail,
  type ProjectEmailFile,
} from "@/db/schema"
import {
  fitsTotalPdfSize,
  MOST_EMAIL_PDFS,
  pickKey,
  uniquePdfNames,
} from "@/lib/project-emails/attachments"
import {
  composedOf,
  isInTime,
  MOST_EMAILS_A_DAY,
  problemsOf,
  stateNow,
} from "@/lib/project-emails/rules"
import { emailPath } from "@/lib/project-paths"
// The tools, which PDFs of screens need registered.
import "@/lib/tools"
import { sendEmail } from "@/server/email/email"
import { projectEmail } from "@/server/email/templates/project-email"
import { startOfDay } from "@/server/projects/invitation-rules"
import { studentsOn, supervisorOn } from "@/server/projects/project-people"
import { tellPeople } from "@/server/projects/tell-people"
import { openProject, type InProject } from "@/server/projects/with-project"
import { isConfirmedSupervisor } from "@/server/supervisors/confirmed-supervisor"
import { checkLimit } from "@/server/workspaces/check-limit"

import {
  changeEmails,
  draftOf,
  emailOf,
  factsOf,
  isStudentOn,
  takesEmails,
  workspaceOf,
} from "./access"
import { attachableFor } from "./attachable"
import {
  couldNotAttach,
  emailNotFound,
  incomplete,
  isBeingSent,
  NoDraftEmailError,
  noSupervisor,
  onlyLeaderSends,
  onlyTheTeam,
  pdfsTooLarge,
  pickGone,
  StaleEmailError,
  tooLateToTry,
  tooManyPdfs,
  tooManyToday,
} from "./email-errors"
import { renderPick } from "./render-pick"
import { auditEmail } from "./write-email"

const PDF_TYPE = "application/pdf"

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

async function assertSupervised(database: Reader, projectId: string) {
  if (!(await confirmedSupervisorOn(database, projectId))) {
    throw noSupervisor()
  }
}

async function countSentToday(database: Reader, actor: string, now: Date) {
  const [sent] = await database
    .select({ today: count() })
    .from(projectEmails)
    .where(
      and(
        eq(projectEmails.senderId, actor),
        gte(projectEmails.firstTriedAt, startOfDay(now))
      )
    )

  return sent!.today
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

  if ((await countSentToday(transaction, actor, now)) >= MOST_EMAILS_A_DAY) {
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

async function markNotSent(
  database: ActionContext["database"],
  email: ProjectEmail
) {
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

// Hands over exactly what is stored, never inside a transaction, and keeps what came of it.
async function handOver(
  ctx: ActionContext,
  project: InProject["project"],
  email: ProjectEmail,
  attachments: EmailAttachment[]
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
        attachments,
      }),
    ctx.transport
  )

  const outcome = outcomeOf(status)

  if (outcome === "sent") {
    await database.transaction((transaction) =>
      markSent({ transaction, actor, project }, email)
    )
  } else if (outcome === "not_sent") {
    await markNotSent(database, email)
  }

  return outcome
}

const pdfAttachment = (fileName: string, content: Buffer): EmailAttachment => ({
  filename: fileName,
  content: content.toString("base64"),
  contentType: PDF_TYPE,
  encoding: "base64",
})

type PreparedPdf = {
  place: number
  kind: ProjectEmailFile["kind"]
  targetId: string
  pickName: string
  fileName: string
  content: Buffer
}

const samePicks = (
  before: readonly Pick<ProjectEmailFile, "place" | "kind" | "targetId">[],
  after: readonly Pick<ProjectEmailFile, "place" | "kind" | "targetId">[]
) =>
  before.length === after.length &&
  before.every(
    (pick, index) =>
      pick.place === after[index]!.place &&
      pick.kind === after[index]!.kind &&
      pick.targetId === after[index]!.targetId
  )

// Step 1: check everything as today without locking, then make all PDFs and check their
// combined size. Returns the made PDFs (empty when none are picked).
async function prepareAttachments(
  ctx: ActionContext,
  projectId: string,
  emailId: string,
  expectedSavedAt: Date,
  now: Date,
  storage: Storages
): Promise<PreparedPdf[]> {
  const { database, actor } = ctx
  const opened = await openProject({ ctx, input: { projectId } })

  // Let changeEmails produce its standard refusal if the project cannot take emails.
  if (!takesEmails(opened.project)) {
    return []
  }

  if (!isStudentOn(opened)) {
    throw onlyTheTeam()
  }

  if (!opened.isLeader) {
    throw onlyLeaderSends()
  }

  checkLimit({
    workspace: await workspaceOf(database, opened),
    limit: "emailBuilder",
  })

  const draft = await emailOf(database, projectId, emailId)

  if (draft.state !== "draft") {
    throw new NoDraftEmailError()
  }

  if (draft.savedAt.getTime() !== expectedSavedAt.getTime()) {
    throw new StaleEmailError()
  }

  const problems = problemsOf(draft)

  if (problems.length > 0) {
    throw incomplete(problems)
  }

  await assertSupervised(database, projectId)

  if ((await countSentToday(database, actor, now)) >= MOST_EMAILS_A_DAY) {
    throw tooManyToday()
  }

  const picks = await database
    .select()
    .from(projectEmailFiles)
    .where(eq(projectEmailFiles.emailId, draft.id))
    .orderBy(asc(projectEmailFiles.place))

  if (picks.length === 0) {
    return []
  }

  if (picks.length > MOST_EMAIL_PDFS) {
    throw tooManyPdfs()
  }

  const { byKey } = await attachableFor(ctx, opened)

  const resolved = picks.map((pick) => {
    const offered = byKey.get(pickKey(pick))

    if (!offered) {
      throw pickGone(pick.pickName)
    }

    return { pick, offered }
  })

  const rendered: {
    pick: ProjectEmailFile
    fileName: string
    content: Buffer
  }[] = []

  for (const { pick, offered } of resolved) {
    const { fileName, content } = await renderPick({
      ctx,
      projectId,
      pick: offered,
      now,
      storage,
    })

    rendered.push({ pick, fileName, content })
  }

  const names = uniquePdfNames(rendered.map(({ fileName }) => fileName))

  if (!fitsTotalPdfSize(rendered.map(({ content }) => content.length))) {
    throw pdfsTooLarge()
  }

  return rendered.map(({ pick, content }, index) => ({
    place: pick.place,
    kind: pick.kind,
    targetId: pick.targetId,
    pickName: pick.pickName,
    fileName: names[index]!,
    content,
  }))
}

// Sends a draft, once:
// 1. Check everything, make all PDFs from the project as it is now, and check their size.
// 2. Store the bytes of each PDF as a new private file.
// 3. Inside the locked transaction, check everything again (with the picks), write the
//    stored file rows and names together with the frozen content, and set to Sending.
// 4. Hand over the email with the stored bytes under the email's key.
// If step 1, 2 or 3 fails, every file stored by this attempt is removed again.
export async function sendProjectEmail({
  ctx,
  input: { projectId, emailId, expectedSavedAt },
  now = new Date(),
  storage = getApp().storages(),
}: {
  ctx: ActionContext
  input: { projectId: string; emailId: string; expectedSavedAt: Date }
  now?: Date
  storage?: Storages
}): Promise<ProjectEmailState> {
  const prepared = await prepareAttachments(
    ctx,
    projectId,
    emailId,
    expectedSavedAt,
    now,
    storage
  )

  // Asked only once there is a PDF to store: without a storage, an email with none is sent.
  const place = () => newFileStore(storage)
  const storedKeys: string[] = []
  let kept = false

  try {
    // Step 2: store each PDF as a new private file.
    for (const file of prepared) {
      try {
        storedKeys.push(
          await place().store.write(file.fileName, PDF_TYPE, file.content)
        )
      } catch (error) {
        console.error("An email PDF could not be stored", {
          projectId,
          emailId,
          fileName: file.fileName,
          error: error instanceof Error ? error.message : String(error),
        })

        throw couldNotAttach(file.pickName)
      }
    }

    // Step 3: locked transaction checks everything again, writes file rows & freezes email.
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

        await assertSupervised(transaction, inside.project.id)
        await assertRoomToday(inside, now)

        const currentPicks = await transaction
          .select()
          .from(projectEmailFiles)
          .where(eq(projectEmailFiles.emailId, draft.id))
          .orderBy(asc(projectEmailFiles.place))

        if (!samePicks(prepared, currentPicks)) {
          throw new StaleEmailError()
        }

        if (currentPicks.length > MOST_EMAIL_PDFS) {
          throw tooManyPdfs()
        }

        if (prepared.length > 0) {
          const { byKey } = await attachableFor(
            { database: transaction, actor },
            inside
          )

          for (const pick of currentPicks) {
            if (!byKey.has(pickKey(pick))) {
              throw pickGone(pick.pickName)
            }
          }

          const insertedFiles = await transaction
            .insert(files)
            .values(
              prepared.map((file, index) => ({
                storage: place().name,
                key: storedKeys[index]!,
                name: file.fileName,
                size: file.content.length,
                contentType: PDF_TYPE,
                uploadedBy: actor,
                projectId,
              }))
            )
            .returning({ id: files.id })

          for (const [index, file] of prepared.entries()) {
            await transaction
              .update(projectEmailFiles)
              .set({
                fileName: file.fileName,
                fileId: insertedFiles[index]!.id,
              })
              .where(
                and(
                  eq(projectEmailFiles.emailId, draft.id),
                  eq(projectEmailFiles.place, file.place)
                )
              )
          }
        }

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

    kept = true

    // Step 4: hand over with the stored bytes.
    return await handOver(
      ctx,
      project,
      email,
      prepared.map(({ fileName, content }) => pdfAttachment(fileName, content))
    )
  } finally {
    if (!kept) {
      for (const key of storedKeys) {
        await place()
          .store.remove(key)
          .catch(() => undefined)
      }
    }
  }
}

type StoredEmailFile = {
  fileName: string
  storage: StorageName
  key: string
}

// Sends one that was not sent again, exactly as it is stored and with the same key. It
// reads the stored PDF bytes and never makes a PDF again. If a stored file cannot be read,
// the email stays Not sent.
export async function tryEmailAgain({
  ctx,
  input: { projectId, emailId },
  now = new Date(),
  storage = getApp().storages(),
}: {
  ctx: ActionContext
  input: { projectId: string; emailId: string }
  now?: Date
  storage?: Storages
}): Promise<ProjectEmailState> {
  const { project, email, storedFiles } = await changeEmails(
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

        const storedFiles: StoredEmailFile[] = []

        return {
          project: inside.project,
          email: undefined,
          storedFiles,
        }
      }

      await assertSupervised(transaction, inside.project.id)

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

      const rows = await transaction
        .select({
          fileName: projectEmailFiles.fileName,
          storage: files.storage,
          key: files.key,
        })
        .from(projectEmailFiles)
        .innerJoin(files, eq(files.id, projectEmailFiles.fileId))
        .where(eq(projectEmailFiles.emailId, found.id))
        .orderBy(asc(projectEmailFiles.place))

      return {
        project: inside.project,
        email: again!,
        storedFiles: rows.map((row) => ({
          fileName: row.fileName!,
          storage: row.storage,
          key: row.key,
        })),
      }
    }
  )

  if (!email) {
    return "sent"
  }

  const attachments: EmailAttachment[] = []

  try {
    for (const file of storedFiles) {
      const bytes = await storeOf(storage, file.storage).read(file.key)

      attachments.push(pdfAttachment(file.fileName, bytes))
    }
  } catch (error) {
    console.error("A stored email PDF could not be read on retry", {
      projectId,
      emailId,
      error: error instanceof Error ? error.message : String(error),
    })
    await markNotSent(ctx.database, email)

    return "not_sent"
  }

  return handOver(ctx, project, email, attachments)
}
