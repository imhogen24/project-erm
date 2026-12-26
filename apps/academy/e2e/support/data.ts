import { randomUUID } from "node:crypto"

import { expect, type Page } from "@playwright/test"
import { createFakeTransport } from "@imhogen/engine/email"
import { unreadCount } from "@imhogen/engine/notifications/notifications"
import { systemActor } from "@imhogen/engine/system"
import { createEmailVerificationToken } from "better-auth/api"
import { hashPassword } from "better-auth/crypto"
import { eq } from "drizzle-orm"

import { createDatabase, type Database } from "@/db"
import type { PlanKey } from "@/db/plans"
import {
  accounts,
  notifications,
  people,
  personProfiles,
  personProjectRoles,
  projects,
  workspaces,
} from "@/db/schema"
import type { ContactFields, GroupFields } from "@/lib/group-fields"
import { groupPath } from "@/lib/groups"
import { workspacePath } from "@/lib/workspace-path"
import { savePersonDetails } from "@/server/accounts/save-person-details"
import { addWorkspaceMember } from "@/server/workspaces/add-workspace-member"
import { createWorkspace } from "@/server/workspaces/create-workspace"
import { addStaff } from "@/server/staff/staff"
import { askForSupervisor } from "@/server/supervisors/ask-for-supervisor"
import { addContact } from "@/server/supervisors/change-contacts"
import { addGroup } from "@/server/supervisors/save-group"
import { setWorkspacePlan } from "@/server/workspaces/set-workspace-plan"

export const PASSWORD = "correct-horse-battery"

// Each helper opens its own connection and closes it, so a test never holds one
// while the browser runs. Emails are random, so tests never collide and can be
// run again against the same dev database.
async function withDatabase<T>(run: (database: Database) => Promise<T>) {
  const url = process.env.DATABASE_URL

  if (!url) {
    throw new Error("DATABASE_URL is not set. Run with `bun run test:e2e`.")
  }

  const database = createDatabase(url)

  try {
    return await run(database)
  } finally {
    await database.pool.end()
  }
}

// On example.com, which no inbox can have: the server never hands these emails
// to the real provider.
export function newEmail() {
  return `${randomUUID()}@example.com`
}

// Someone whose email is already confirmed, and who has set up their account
// unless the test is about doing that.
export async function makePerson(
  name = "Yaw Frimpong",
  { setUp = true }: { setUp?: boolean } = {}
) {
  const email = newEmail()

  const id = await withDatabase(async (database) => {
    const [person] = await database
      .insert(people)
      .values({ name, email, emailVerified: true, accountType: "client" })
      .returning({ id: people.id })

    await database.insert(accounts).values({
      personId: person!.id,
      accountId: person!.id,
      providerId: "credential",
      password: await hashPassword(PASSWORD),
    })

    if (setUp) {
      await savePersonDetails({
        ctx: { database, actor: person!.id },
        input: {
          persona: "student",
          phone: "+233 24 123 4567",
          university: "KNUST — Kwame Nkrumah Univ. of Science & Tech",
          department: "Mechanical",
        },
      })
    }

    return person!.id
  })

  return { id, name, email }
}

// As the command staff:add does.
export async function makeStaff(email: string) {
  await withDatabase((database) => addStaff(database, email))
}

// A department or an association, added by a member of staff as the app does.
export async function makeGroup(staff: string, input: GroupFields) {
  return withDatabase(async (database) => {
    const { id } = await addGroup({ ctx: { database, actor: staff }, input })

    return { id, path: groupPath(id) }
  })
}

export async function makeContact(
  staff: string,
  groupId: string,
  contact: Pick<ContactFields, "name" | "email" | "position">
) {
  await withDatabase((database) =>
    addContact({
      ctx: { database, actor: staff, transport: createFakeTransport() },
      input: { ...contact, groupId, howChecked: "Called the office" },
    })
  )
}

// A project whose team has one student, who asks for this supervisor: of
// an association's team, or of an independent one without a group.
export async function askSupervisor(
  student: { id: string },
  supervisor: { name: string; email: string },
  { groupId, project }: { groupId?: string; project: string }
) {
  return withDatabase(async (database) => {
    const [made] = await database
      .insert(projects)
      .values({
        name: project,
        requestId: `IGA-${randomUUID()}`,
        serviceTrack: "AC-PD",
      })
      .returning({ id: projects.id })

    await database
      .insert(personProjectRoles)
      .values({ projectId: made!.id, personId: student.id, role: "PL" })

    return askForSupervisor({
      ctx: { database, actor: student.id, transport: createFakeTransport() },
      input: {
        ...supervisor,
        projectId: made!.id,
        teamKind: groupId ? "student_association" : "independent",
        groupId,
      },
    })
  })
}

// A department's contact with an account set up as a lecturer, who has
// no workspace.
export async function makeLecturerContact(staff: string, groupId: string) {
  const person = await makePerson("Prof. Akua Sarpong", { setUp: false })

  await withDatabase((database) =>
    savePersonDetails({
      ctx: { database, actor: person.id },
      input: {
        persona: "lecturer",
        phone: "+233 54 123 4567",
        university: "KNUST — Kwame Nkrumah Univ. of Science & Tech",
        department: "Mechanical",
      },
    })
  )
  await makeContact(staff, groupId, {
    name: person.name,
    email: person.email,
    position: "department_contact",
  })

  return person
}

// Made as the app makes one, so its owner is its first member.
export async function makeWorkspace(owner: string, name: string) {
  return withDatabase(async (database) => {
    const { id } = await createWorkspace({
      ctx: { database, actor: owner },
      input: { name },
    })

    return { id, name, path: workspacePath(id) }
  })
}

// Adds them as the owner would, which tells them in the bell.
export async function joinWorkspace(
  workspaceId: string,
  owner: string,
  personId: string
) {
  await withDatabase((database) =>
    addWorkspaceMember({
      ctx: { database, actor: owner },
      input: { workspaceId, personId },
    })
  )
}

export async function putOnPlan(
  workspaceId: string,
  plan: PlanKey,
  endsOn: string | null = null
) {
  await withDatabase((database) =>
    setWorkspacePlan({
      ctx: { database, actor: systemActor },
      input: { workspaceId, plan, endsOn },
    })
  )
}

// Inserted directly, so a test can pick when it was made.
export async function addNotification(
  personId: string,
  title: string,
  createdAt: Date,
  path = "/",
  text?: string
) {
  return withDatabase(async (database) => {
    const [added] = await database
      .insert(notifications)
      .values({
        personId,
        kind: "added_to_workspace",
        title,
        path,
        text,
        createdAt,
      })
      .returning({ id: notifications.id })

    return added!.id
  })
}

export async function unreadOf(personId: string) {
  return withDatabase((database) => unreadCount(database, personId))
}

export async function accountOf(email: string) {
  return withDatabase(async (database) => {
    const [person] = await database
      .select({
        name: people.name,
        accountType: people.accountType,
        emailVerified: people.emailVerified,
      })
      .from(people)
      .where(eq(people.email, email))

    return person
  })
}

// What someone's setup saved: who they are, and the workspaces they made.
export async function setUpOf(personId: string) {
  return withDatabase(async (database) => {
    const [profile] = await database
      .select({
        persona: personProfiles.persona,
        phone: personProfiles.phone,
        university: personProfiles.university,
        department: personProfiles.department,
      })
      .from(personProfiles)
      .where(eq(personProfiles.personId, personId))

    const made = await database
      .select({ name: workspaces.name, plan: workspaces.plan })
      .from(workspaces)
      .where(eq(workspaces.createdBy, personId))

    return { profile, workspaces: made }
  })
}

// The link in the confirm-email message. It is never stored, and a test never
// reads a real inbox, so the test signs the same token the server would.
// `lastsSeconds` below zero makes one that has expired.
export async function confirmLink(
  email: string,
  lastsSeconds?: number,
  opens = "/welcome"
) {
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

  return `/api/auth/verify-email?token=${token}&callbackURL=${encodeURIComponent(opens)}`
}

export async function fillSignIn(page: Page, email: string, password: string) {
  await page.getByLabel("Email").fill(email)
  await page.getByLabel("Password").fill(password)
  await page.getByRole("button", { name: "Sign in" }).click()
}

export async function signIn(
  page: Page,
  email: string,
  opens = "Your projects"
) {
  await page.goto("/sign-in")
  await fillSignIn(page, email, PASSWORD)
  await expect(
    page.getByRole("heading", { name: opens, level: 1 })
  ).toBeVisible({ timeout: 30_000 })
}

export function sidewaysScroll(page: Page) {
  return page.evaluate(
    () =>
      document.documentElement.scrollWidth -
      document.documentElement.clientWidth
  )
}
