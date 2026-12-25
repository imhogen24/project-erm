// The ERM's engine setup: these helpers call engine actions directly.
import "@/lib/tools"

import { randomUUID } from "node:crypto"

import { expect, type Page } from "@playwright/test"
import { createEmailVerificationToken } from "better-auth/api"
import { hashPassword } from "better-auth/crypto"
import { and, eq } from "drizzle-orm"

import { createDatabase } from "@/db"

import { requestChange } from "@imhogen/engine/change-requests/change-requests"
import { qualificationsOf } from "@/server/company-roles/company-roles"
import { acceptInvite, createInvite } from "@/server/invites/invites"
import {
  accounts,
  emailLog,
  files,
  intakeSubmissions,
  people,
  personCompanyRoles,
  personProjectRoles,
  projects,
  toolRecords,
  type JsonObject,
  type RecordState,
  type Role,
} from "@/db/schema"

export const PASSWORD = "correct-horse-battery"

function connect() {
  const url = process.env.DATABASE_URL

  if (!url) {
    throw new Error("DATABASE_URL is not set. Run with `bun run test:e2e`.")
  }

  return createDatabase(url)
}

// Each helper opens its own connection and closes it, so a test never holds one
// while the browser runs. Names carry a random tag, so tests never collide and
// can be run again against the same dev database.
async function withDatabase<T>(
  run: (database: ReturnType<typeof connect>) => Promise<T>
) {
  const database = connect()

  try {
    return await run(database)
  } finally {
    await database.pool.end()
  }
}

export function tag() {
  return randomUUID().slice(0, 8)
}

export async function makePerson(name = `Person ${tag()}`) {
  const email = `${tag()}-${tag()}@example.com`

  const id = await withDatabase(async (database) => {
    const [person] = await database
      .insert(people)
      .values({ name, email, emailVerified: true })
      .returning({ id: people.id })

    await database.insert(accounts).values({
      personId: person!.id,
      accountId: person!.id,
      providerId: "credential",
      password: await hashPassword(PASSWORD),
    })

    return person!.id
  })

  return { id, name, email }
}

export async function makeProject(
  name = `Project ${tag()}`,
  serviceTrack: "Tier_1" | "Tier_3" = "Tier_1"
) {
  const requestId = `${serviceTrack === "Tier_3" ? "T3" : "T1"}-${randomUUID()}`

  const id = await withDatabase(async (database) => {
    const [project] = await database
      .insert(projects)
      .values({ name, requestId, serviceTrack })
      .returning({ id: projects.id })

    return project!.id
  })

  return { id, name, requestId }
}

// The project's status, such as "closed" once a hard stop is locked.
export async function projectStatusOf(projectId: string) {
  const [project] = await withDatabase((database) =>
    database
      .select({ status: projects.status })
      .from(projects)
      .where(eq(projects.id, projectId))
  )

  return project?.status
}

export async function giveRoles(
  personId: string,
  projectId: string,
  roles: Role[]
) {
  await withDatabase((database) =>
    database
      .insert(personProjectRoles)
      .values(roles.map((role) => ({ personId, projectId, role })))
  )
}

// The ERM's saved copy of a website request, as the intake would have made it.
export async function addClientRequest(
  projectId: string,
  submission: JsonObject,
  requestId = `T1-${randomUUID()}`
) {
  await withDatabase((database) =>
    database
      .insert(intakeSubmissions)
      .values({ requestId, serviceTrack: "Tier_1", projectId, submission })
  )
}

// A D1.4 email as the email log holds it after Send and the delivery check.
// Retry is offered only for a bounced one.
export async function addAcknowledgementEmail(
  projectId: string,
  recordId: string,
  recipient: string,
  status: "sent" | "delivered" | "bounced"
) {
  await withDatabase((database) =>
    database.insert(emailLog).values({
      recipient,
      kind: "acknowledgement",
      projectId,
      recordId,
      messageId: `e2e-${randomUUID()}`,
      status,
      key: `acknowledgement:${recordId}`,
    })
  )
}

// `submittedBy` is who sent it for approval, for a record past draft.
export async function addRecord(
  projectId: string,
  toolId: string,
  state: RecordState,
  extra: {
    payload?: JsonObject
    submittedBy?: string
    submittedAt?: Date
    lockedAt?: Date
    // The payment milestone cycle of a tool run once per milestone.
    cycle?: number
  } = {}
) {
  const [record] = await withDatabase((database) =>
    database
      .insert(toolRecords)
      .values({ projectId, toolId, state, ...extra })
      .returning({ id: toolRecords.id })
  )

  return record!.id
}

// The project handed over on `day`, as D11.4's lock records it.
export async function handOver(projectId: string, day: string) {
  await withDatabase((database) =>
    database
      .update(projects)
      .set({ handoverDate: day, warrantyStartDate: day })
      .where(eq(projects.id, projectId))
  )
}

// Waits for the form to be ready before typing, and gives the first page after
// sign-in time to compile on a cold dev server.
export async function signIn(page: Page, email: string) {
  await page.goto("/sign-in", { waitUntil: "networkidle" })
  await page.getByLabel("Email").fill(email)
  await page.getByLabel("Password").fill(PASSWORD)
  await page.getByRole("button", { name: "Sign in" }).click()
  await expect(page).toHaveURL(/\/$/, { timeout: 30_000 })
}

export async function sidewaysScroll(page: Page) {
  return page.evaluate(
    () =>
      document.documentElement.scrollWidth -
      document.documentElement.clientWidth
  )
}

// An invite made through the real invite logic, so its token and hash are real.
export async function makeInvite(
  adminId: string,
  projectId: string,
  input: { email?: string; name?: string; roles?: Role[] } = {}
) {
  const email = input.email ?? `${tag()}-${tag()}@example.com`
  const name = input.name ?? `Invitee ${tag()}`

  const created = await withDatabase((database) =>
    createInvite(
      database,
      adminId,
      { email, name, projectId, roles: input.roles ?? ["PM"] },
      { baseURL: "http://localhost:3000" }
    )
  )

  if (created.status !== "invited") {
    throw new Error("Expected an invite, not an added person")
  }

  return { email, name, token: created.link.split("/invite/")[1]! }
}

export async function expireInvite(email: string) {
  await withDatabase((database) =>
    database.pool.query(
      "UPDATE invitations SET expires_at = now() - interval '1 minute' WHERE email = $1",
      [email]
    )
  )
}

export async function useUpInvite(token: string) {
  await withDatabase((database) =>
    acceptInvite(database, token, "some-other-password")
  )
}

// Only a company-wide IT/Admin may invite.
export async function makeAdmin(name?: string) {
  const person = await makePerson(name)

  await withDatabase((database) =>
    database
      .insert(personCompanyRoles)
      .values({ personId: person.id, role: "IT/Admin" })
  )

  return person
}

// The roles a person has been qualified for, found by their email.
export async function qualificationsFor(email: string) {
  return withDatabase(async (database) => {
    const [person] = await database
      .select({ id: people.id })
      .from(people)
      .where(eq(people.email, email))

    return person ? qualificationsOf(database, person.id) : []
  })
}

// Company-wide, so the person is qualified for the roles and has no access.
export async function makeQualified(name: string, roles: Role[]) {
  const person = await makePerson(name)

  await withDatabase((database) =>
    database
      .insert(personCompanyRoles)
      .values(roles.map((role) => ({ personId: person.id, role })))
  )

  return person
}

// Runs `run` while nobody but the people made inside it is qualified for the
// role, then puts everyone back. A screen that lists every qualified person
// cannot otherwise be shown "nobody is free".
export async function withNoOneElseQualified(
  role: Role,
  run: () => Promise<void>
) {
  const others = await withDatabase(async (database) =>
    database
      .delete(personCompanyRoles)
      .where(eq(personCompanyRoles.role, role))
      .returning()
  )

  try {
    await run()
  } finally {
    await withDatabase(async (database) => {
      await database
        .delete(personCompanyRoles)
        .where(eq(personCompanyRoles.role, role))

      if (others.length > 0) {
        await database
          .insert(personCompanyRoles)
          .values(others)
          .onConflictDoNothing()
      }
    })
  }
}

// An open change request on a locked record, made through the real logic.
export async function makeChangeRequest(
  personId: string,
  recordId: string,
  reason: string
) {
  await withDatabase((database) =>
    requestChange({
      ctx: { database, actor: personId },
      input: { recordId, reason },
    })
  )
}

// Locks the tools before D1.8 on the Tier 1 route, so D1.8 is open. D1.5
// opens only once D1.4's email was delivered.
export async function lockEarlierTools(projectId: string) {
  for (const toolId of [
    "D1.1",
    "D1.2",
    "D1.3",
    "D1.4",
    "D1.5",
    "D1.6",
    "D1.7",
  ]) {
    await addRecord(
      projectId,
      toolId,
      "locked",
      toolId === "D1.4" ? { payload: { deliveryStatus: "Delivered" } } : {}
    )
  }
}

// The account a person made at /sign-up, or nothing yet.
export async function accountOf(email: string) {
  return withDatabase(async (database) => {
    const [person] = await database
      .select({
        accountType: people.accountType,
        emailVerified: people.emailVerified,
      })
      .from(people)
      .where(eq(people.email, email))

    return person
  })
}

// The link in the confirm-email message. It is never stored, and a test never
// reads a real inbox, so the test signs the same token the server would.
// `lastsSeconds` below zero makes one that has expired.
export async function confirmLink(email: string, lastsSeconds?: number) {
  const secret = process.env.BETTER_AUTH_SECRET

  if (!secret) {
    throw new Error(
      "BETTER_AUTH_SECRET is not set. Run with `bun run test:e2e`."
    )
  }

  const token = await createEmailVerificationToken(
    secret,
    email,
    undefined,
    lastsSeconds
  )

  return `/api/auth/verify-email?token=${token}&callbackURL=%2F`
}

// A client who made their own account and confirmed their email.
export async function makeClient(name = `Client ${tag()}`) {
  const person = await makePerson(name)

  await withDatabase((database) =>
    database
      .update(people)
      .set({ accountType: "client" })
      .where(eq(people.id, person.id))
  )

  return person
}

// What UploadThing's callback saves once a file is stored, for tests that
// stand in for UploadThing.
export async function addUpload(
  personId: string,
  key: string,
  name: string,
  projectId?: string,
  contentType = "application/pdf"
) {
  return withDatabase(async (database) => {
    const [file] = await database
      .insert(files)
      .values({
        storage: "uploadthing",
        key,
        name,
        size: 2048,
        contentType,
        uploadedBy: personId,
        projectId,
      })
      .returning({ id: files.id, name: files.name })

    return file!
  })
}

// The files D1.1 lists on a project.
export async function d11FilesOf(projectId: string) {
  return withDatabase(async (database) => {
    const [record] = await database
      .select({ payload: toolRecords.payload })
      .from(toolRecords)
      .where(
        and(
          eq(toolRecords.projectId, projectId),
          eq(toolRecords.toolId, "D1.1")
        )
      )

    return record?.payload.attachedFiles
  })
}
