import type { Database, Transaction } from "@imhogen/engine/db"
import { EngineError } from "@imhogen/engine/errors"
import { systemActor } from "@imhogen/engine/system"
import { and, eq, sql } from "drizzle-orm"

import { accessLog, people, personCompanyRoles, type Role } from "@/db/schema"
import { isStudentAccount } from "@/server/supervisors/is-student"

// The two roles of IMHOGEN's own people, each held company-wide, as a sentence names
// them.
export const staffNames = {
  IMHOGEN: "IMHOGEN staff",
  Finance: "finance staff",
} as const satisfies Partial<Record<Role, string>>

export type StaffRole = keyof typeof staffNames

// IMHOGEN's staff are the people who hold the role IMHOGEN company-wide, and its
// finance staff those who hold Finance. Only the commands staff:add and staff:remove
// give and take them, so nothing in the app calls these two. A command has no signed-in person: the System is the one
// in the access log.

// Held until the role is saved. Setting up an account holds it too, so nobody becomes a
// student at the moment they become staff.
async function confirmedAccount(transaction: Transaction, email: string) {
  const [person] = await transaction
    .select({ id: people.id, email: people.email })
    .from(people)
    .where(
      and(
        sql`lower(${people.email}) = ${email.trim().toLowerCase()}`,
        eq(people.emailVerified, true)
      )
    )
    .for("no key update")

  if (!person || person.id === systemActor) {
    throw new EngineError(
      "NOT_FOUND",
      `No account has the confirmed email ${email}.`
    )
  }

  return person
}

// Returns whether they were added: someone who is staff already stays as they
// are, with no second log line.
export async function addStaff(
  database: Database,
  email: string,
  role: StaffRole = "IMHOGEN"
): Promise<boolean> {
  return database.transaction(async (transaction) => {
    const person = await confirmedAccount(transaction, email)

    if (await isStudentAccount(transaction, person.id)) {
      throw new EngineError(
        "INVALID_INPUT",
        `${email} is a student's account, so it cannot be ${staffNames[role]}.`
      )
    }

    const added = await transaction
      .insert(personCompanyRoles)
      .values({ personId: person.id, role })
      .onConflictDoNothing()
      .returning({ role: personCompanyRoles.role })

    if (added.length === 0) {
      return false
    }

    await transaction.insert(accessLog).values({
      actorId: systemActor,
      action: "roles_added",
      personId: person.id,
      email: person.email,
      roles: [role],
    })

    return true
  })
}

// Returns whether they were removed. It counts from their next request on.
export async function removeStaff(
  database: Database,
  email: string,
  role: StaffRole = "IMHOGEN"
): Promise<boolean> {
  return database.transaction(async (transaction) => {
    const person = await confirmedAccount(transaction, email)

    const removed = await transaction
      .delete(personCompanyRoles)
      .where(
        and(
          eq(personCompanyRoles.personId, person.id),
          eq(personCompanyRoles.role, role)
        )
      )
      .returning({ role: personCompanyRoles.role })

    if (removed.length === 0) {
      return false
    }

    await transaction.insert(accessLog).values({
      actorId: systemActor,
      action: "roles_removed",
      personId: person.id,
      email: person.email,
      roles: [role],
    })

    return true
  })
}
