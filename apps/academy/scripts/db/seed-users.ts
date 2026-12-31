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

import { withSamples } from "./all-samples"
import { seedAppFeedback } from "./seed-app-feedback"
import { SEED_PASSWORD } from "./seed-data"
import { seedChange } from "./seed-changes"
import { seedCapacity } from "./seed-capacity"
import { seedKeptPages } from "./seed-kept-pages"
import { seedLinked } from "./seed-linked"
import { seedFinalMinutes } from "./seed-final-minutes"
import { seedReviewMinutesSetting } from "./seed-review-minutes-setting"
import { seedMinutes } from "./seed-minutes"
import { seedOrigin } from "./seed-origin"
import { AFTER_EVERY_SAMPLE, raiseCounter, seedProjects } from "./seed-projects"
import { seedPrototype } from "./seed-prototype"
import { seedQuotes } from "./seed-quotes"
import { seedResearch } from "./seed-research"
import { seedNextReleases } from "./seed-next-releases"
import { seedApprovals, seedReviews } from "./seed-reviews"
import { seedScreens } from "./seed-screens"
import { seedVouchers } from "./seed-vouchers"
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

  if (existing) {
    return { id: existing.id, isNew: false }
  }

  const created = await createWorkspace({
    ctx: { database, actor: owner },
    input: { name },
  })

  return { id: created.id, isNew: true }
}

// Puts the test accounts, their workspaces and every sample project into a local
// database. Every step must be safe to run again, because `bun run dev:academy` runs
// this on each start.
export async function seed(url: string, all = withSamples()): Promise<void> {
  assertLocal(url, "seed")

  const database = createDatabase(url)

  try {
    const passwordHash = await hashPassword(SEED_PASSWORD)

    for (const person of all.people) {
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

      if (person.isFinance) {
        await addStaff(database, person.email, "Finance")
      }
    }

    const made = []

    // Every workspace before any member, so each person joins their own first
    // and it is the one that opens when they sign in.
    for (const { name, plan, owner, members } of all.workspaces) {
      const ownerId = await idOf(database, owner.email)

      const { id: workspaceId, isNew } = await findOrCreateWorkspace(
        database,
        ownerId,
        name
      )

      made.push({ name, workspaceId, plan, ownerId, members, isNew })
    }

    for (const { workspaceId, plan, ownerId, members, isNew } of made) {
      for (const member of members) {
        await addWorkspaceMember({
          ctx: { database, actor: ownerId },
          input: { workspaceId, personId: await idOf(database, member.email) },
        })
      }

      if (isNew) {
        await setWorkspacePlan({
          ctx: { database, actor: systemActor },
          input: { workspaceId, plan, endsOn: null },
        })
      }
    }

    const id = (email: string) => idOf(database, email)

    const groupIds = await seedSupervisors(database, id, all.projects)

    await seedVouchers(database, id, groupIds)

    await seedProjects(
      database,
      {
        groupIds,
        idOf: id,
        workspaceIds: new Map(
          made.map(({ name, workspaceId }) => [name, workspaceId])
        ),
      },
      all.projects
    )
    await seedScreens(database, id, all.screens)
    await seedMinutes(database, id)
    await seedReviews(database, id, all.reviews)
    await seedFinalMinutes(database, id)
    await seedReviewMinutesSetting(database, id)
    await seedApprovals(database, id, all.reviews)
    await seedScreens(database, id, all.nextScreens)
    await seedNextReleases(database, id)
    await seedKeptPages(database, id)
    await seedChange(database, id)
    await seedResearch(database, id)
    await seedPrototype(database, id)
    await seedLinked(database, id)
    await seedOrigin(database, id)
    await seedCapacity(database, id)
    await seedAppFeedback(database, id)

    for (const more of all.more) {
      await more(database, id)
    }

    // After the project whose team shares its portfolio page.
    await seedQuotes(database, id)

    await raiseCounter(database, AFTER_EVERY_SAMPLE)
  } finally {
    await database.pool.end()
  }
}
