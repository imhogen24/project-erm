import { and, eq, inArray } from "drizzle-orm"

import {
  people,
  personProjectRoles,
  projects,
  type Role,
} from "@/db/schema"
import type { Transaction } from "@imhogen/engine/audit"

import { oneHolderRoles } from "./limits"

export class TeamRuleError extends Error {}

export class RoleTakenError extends TeamRuleError {}

export class RoleConflictError extends TeamRuleError {}

export type TeamProblem = "multiple_le" | "pm_is_le"

// The broken team rules on a project: more than one Lead Engineer, or the same
// person holding both PM and LE. Live projects may already hold these, so the
// app reports them without refusing to open the project.
export function teamProblemsOf(
  rows: readonly { personId: string; role: Role }[]
): TeamProblem[] {
  const leadEngineers = new Set<string>()
  const projectManagers = new Set<string>()

  for (const row of rows) {
    if (row.role === "LE") {
      leadEngineers.add(row.personId)
    } else if (row.role === "PM") {
      projectManagers.add(row.personId)
    }
  }

  const problems: TeamProblem[] = []

  if (leadEngineers.size > 1) {
    problems.push("multiple_le")
  }

  if ([...projectManagers].some((id) => leadEngineers.has(id))) {
    problems.push("pm_is_le")
  }

  return problems
}

function withAcceptNote(reason: string, onAccept?: boolean) {
  if (!onAccept) {
    return reason
  }

  const sentence = reason.endsWith(".") ? reason : `${reason}.`

  return `${sentence} Ask IT/Admin for a new invite.`
}

function roleTakenMessage(role: Role) {
  if (role === "LE") {
    return "This project already has a Lead Engineer."
  }

  return `This project already has a ${role}`
}

async function nameOf(transaction: Transaction, personId: string) {
  const [person] = await transaction
    .select({ name: people.name })
    .from(people)
    .where(eq(people.id, personId))

  return person?.name ?? "This person"
}

// Checks the project team rule inside the caller's transaction, with the
// project row locked so two concurrent assignments or accepts run one after
// the other. Roles the person already holds on the project change nothing and
// are never refused, even on a project that already breaks the rule.
export async function assertTeamRoles(
  transaction: Transaction,
  input: {
    projectId: string
    personId: string | null
    roles: readonly Role[]
    onAccept?: boolean
  }
): Promise<void> {
  if (input.roles.length === 0) {
    return
  }

  const [project] = await transaction
    .select({ id: projects.id })
    .from(projects)
    .where(eq(projects.id, input.projectId))
    .for("no key update")

  if (!project) {
    return
  }

  const held = await transaction
    .select({
      personId: personProjectRoles.personId,
      role: personProjectRoles.role,
    })
    .from(personProjectRoles)
    .where(
      and(
        eq(personProjectRoles.projectId, input.projectId),
        inArray(personProjectRoles.role, [...oneHolderRoles])
      )
    )

  const heldByPerson = new Set(
    input.personId
      ? held
          .filter((row) => row.personId === input.personId)
          .map((row) => row.role)
      : []
  )

  const adding = [...new Set(input.roles)].filter(
    (role) => !heldByPerson.has(role)
  )

  if (adding.length === 0) {
    return
  }

  if (adding.includes("PM") && adding.includes("LE")) {
    throw new RoleConflictError(
      withAcceptNote(
        "One person cannot be Project Manager and Lead Engineer of the same project.",
        input.onAccept
      )
    )
  }

  if (input.personId && heldByPerson.has("PM") && adding.includes("LE")) {
    const name = await nameOf(transaction, input.personId)

    throw new RoleConflictError(
      withAcceptNote(
        `${name} is the Project Manager of this project, so they cannot be its Lead Engineer.`,
        input.onAccept
      )
    )
  }

  if (input.personId && heldByPerson.has("LE") && adding.includes("PM")) {
    const name = await nameOf(transaction, input.personId)

    throw new RoleConflictError(
      withAcceptNote(
        `${name} is the Lead Engineer of this project, so they cannot be its Project Manager.`,
        input.onAccept
      )
    )
  }

  for (const role of adding) {
    if (
      oneHolderRoles.includes(role) &&
      held.some((row) => row.role === role)
    ) {
      throw new RoleTakenError(
        withAcceptNote(roleTakenMessage(role), input.onAccept)
      )
    }
  }
}
