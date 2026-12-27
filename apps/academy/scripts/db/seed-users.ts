import { hashPassword } from "better-auth/crypto"
import { systemActor } from "@imhogen/engine/system"
import { and, eq } from "drizzle-orm"

import { createDatabase, type Database } from "@/db"
import { assertLocal } from "@/db/local"
import { accounts, people, workspaces } from "@/db/schema"
import { savePersonDetails } from "@/server/accounts/save-person-details"
import { addWorkspaceMember } from "@/server/workspaces/add-workspace-member"
import { createWorkspace } from "@/server/workspaces/create-workspace"
import { setWorkspacePlan } from "@/server/workspaces/set-workspace-plan"

import { addStaff } from "@/server/staff/staff"

import {
  SEED_PASSWORD,
  seededNextScreens,
  seededPeople,
  seededWorkspaces,
} from "./seed-data"
import { seedChange } from "./seed-changes"
import { seedCharts } from "./seed-charts"
import { seedLinked } from "./seed-linked"
import { seedMinutes } from "./seed-minutes"
import { seedOrigin } from "./seed-origin"
import { raiseCounter, seedProjects } from "./seed-projects"
import { seedPrototype } from "./seed-prototype"
import { seedResearch } from "./seed-research"
import { seedApprovals, seedReviews } from "./seed-reviews"
import { seedScreens } from "./seed-screens"
import { seedThesis } from "./seed-thesis"
import { seedSupervisors } from "./seed-supervisors"

// Adds only what is missing, so a person already there keeps their name and
// the password they set.
async function addPerson(
  database: Database,
  person: { name: string; email: string },
  passwordHash: string
) {
  await database.transaction(async (transaction) => {
    // As sign-up makes them ("client": signed up by themselves), confirmed.
    await transaction
      .insert(people)
      .values({
        name: person.name,
        email: person.email,
        emailVerified: true,
        accountType: "client",
      })
      .onConflictDoNothing({ target: people.email })

    const [added] = await transaction
      .select({ id: people.id })
      .from(people)
      .where(eq(people.email, person.email))

    const personId = added!.id

    const [account] = await transaction
      .select({ id: accounts.id })
      .from(accounts)
      .where(
        and(
          eq(accounts.personId, personId),
          eq(accounts.providerId, "credential")
        )
      )

    if (!account) {
      await transaction.insert(accounts).values({
        personId,
        accountId: personId,
        providerId: "credential",
        password: passwordHash,
      })
    }
  })
}

async function idOf(database: Database, email: string) {
  const [person] = await database
    .select({ id: people.id })
    .from(people)
    .where(eq(people.email, email))

  return person!.id
}

// A workspace is known by its name and who made it.
async function findOrCreateWorkspace(
  database: Database,
  owner: string,
  name: string
) {
  const [existing] = await database
    .select({ id: workspaces.id })
    .from(workspaces)
    .where(and(eq(workspaces.name, name), eq(workspaces.createdBy, owner)))
    .limit(1)

  return (
    existing ??
    (await createWorkspace({
      ctx: { database, actor: owner },
      input: { name },
    }))
  )
}

// Puts the test accounts, their workspaces, their projects, their supervisor
// requests, what eight teams filled in, the phases they submitted, the change one of
// them made, two research projects that ended badly, one that writes its thesis, a line
// whose machines can start projects, one with a project started from it and a line with
// charts into a local database. Every step must be safe to run again, because
// `bun run dev:academy` runs this on each start.
export async function seed(url: string): Promise<void> {
  assertLocal(url, "seed")

  const database = createDatabase(url)

  try {
    const passwordHash = await hashPassword(SEED_PASSWORD)

    for (const person of seededPeople) {
      await addPerson(database, person, passwordHash)

      if (person.details) {
        await savePersonDetails({
          ctx: { database, actor: await idOf(database, person.email) },
          input: person.details,
        })
      }

      if (person.isStaff) {
        await addStaff(database, person.email)
      }
    }

    const made = []

    // Every workspace before any member, so each person joins their own first
    // and it is the one that opens when they sign in.
    for (const { name, plan, owner, members } of seededWorkspaces) {
      const ownerId = await idOf(database, owner.email)

      const { id: workspaceId } = await findOrCreateWorkspace(
        database,
        ownerId,
        name
      )

      made.push({ name, workspaceId, plan, ownerId, members })
    }

    for (const { workspaceId, plan, ownerId, members } of made) {
      for (const member of members) {
        await addWorkspaceMember({
          ctx: { database, actor: ownerId },
          input: { workspaceId, personId: await idOf(database, member.email) },
        })
      }

      await setWorkspacePlan({
        ctx: { database, actor: systemActor },
        input: { workspaceId, plan, endsOn: null },
      })
    }

    const groupIds = await seedSupervisors(database, (email) =>
      idOf(database, email)
    )

    await seedProjects(database, {
      groupIds,
      idOf: (email) => idOf(database, email),
      workspaceIds: new Map(
        made.map(({ name, workspaceId }) => [name, workspaceId])
      ),
    })
    await seedScreens(database, (email) => idOf(database, email))
    await seedMinutes(database, (email) => idOf(database, email))
    await seedReviews(database, (email) => idOf(database, email))
    await seedApprovals(database, (email) => idOf(database, email))
    await seedScreens(
      database,
      (email) => idOf(database, email),
      seededNextScreens
    )
    await seedChange(database, (email) => idOf(database, email))
    await seedResearch(database, (email) => idOf(database, email))
    await seedPrototype(database, (email) => idOf(database, email))
    await seedThesis(database, (email) => idOf(database, email))
    await seedLinked(database, (email) => idOf(database, email))
    await seedOrigin(database, (email) => idOf(database, email))
    await raiseCounter(database, { isLinkedMade: true })
    await seedCharts(database, (email) => idOf(database, email))
  } finally {
    await database.pool.end()
  }
}
