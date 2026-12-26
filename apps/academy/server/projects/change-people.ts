import type { ActionContext } from "@imhogen/engine/context"
import { isUuid } from "@imhogen/engine/fields/is-uuid"
import { rolesOn } from "@imhogen/engine/permissions"

import { studentRoles, type Role } from "@/db/schema"
import {
  leaderFields,
  rolesFields,
  type LeaderFields,
  type RolesFields,
} from "@/lib/invitation-fields"
import { projectPath, teamPath } from "@/lib/project-paths"
import { roleNames } from "@/lib/role-names"
import {
  confirmedRequestOf,
  isConfirmedSupervisor,
} from "@/server/supervisors/confirmed-supervisor"
import { lockRequest } from "@/server/supervisors/request-rows"
import { removeWorkspaceMember } from "@/server/workspaces/remove-workspace-member"
import { invalidInput } from "@/server/workspaces/workspace-errors"

import {
  cannotLeave,
  namesNoLeader,
  projectNotFound,
  wrongField,
} from "./project-errors"
import { everyoneOn, leaderOf, personOf, setRolesOn } from "./project-people"
import { tellPeople } from "./tell-people"
import { changeProject, type InProject } from "./with-project"

const isStudentRole = (role: Role) => studentRoles.some((each) => each === role)

const about = ({ transaction, actor, project }: InProject) => ({
  transaction,
  actor,
  projectId: project.id,
})

async function memberOf({ transaction, project }: InProject, personId: string) {
  const roles = isUuid(personId)
    ? await rolesOn(transaction, personId, project.id)
    : []

  if (roles.length === 0) {
    throw projectNotFound()
  }

  return { person: await personOf(transaction, personId), roles }
}

// Gives a student on the project other roles. The leader stays the leader, and
// may have none besides. Only the leader.
export async function changeRoles({
  ctx,
  input: { projectId, personId, ...input },
}: {
  ctx: ActionContext
  input: RolesFields & { projectId: string; personId: string }
}): Promise<void> {
  await changeProject({ ctx, projectId, leaderOnly: true }, async (inside) => {
    const { person, roles } = await memberOf(inside, personId)

    if (!roles.some(isStudentRole)) {
      throw projectNotFound()
    }

    const isLeader = roles.includes("PL")
    const parsed = rolesFields(isLeader).safeParse(input)

    if (!parsed.success) {
      throw invalidInput(parsed.error)
    }

    const next: Role[] = [
      ...(isLeader ? (["PL"] as const) : []),
      ...new Set(parsed.data.roles),
    ]

    const changed = await setRolesOn(inside.transaction, {
      actor: inside.actor,
      person,
      projectId,
      roles: next,
    })

    if (changed) {
      await tellPeople(about(inside), {
        to: [person],
        kind: "roles_changed",
        title: `Your roles on ${inside.project.name} changed`,
        text: next.map((role) => roleNames[role]).join(", "),
        path: teamPath(projectId),
      })
    }
  })
}

// Takes a person off the project, and out of its workspace unless they own it
// or are on another project in it. What they signed stays under their name: a
// signature holds the person, not the role.
async function takeOff(
  inside: InProject,
  person: { id: string; email: string }
) {
  const { transaction, actor, project, details } = inside

  await setRolesOn(transaction, {
    actor,
    person,
    projectId: project.id,
    roles: [],
  })
  await removeWorkspaceMember({
    ctx: { transaction, actor },
    input: { workspaceId: details.workspaceId, personId: person.id },
  })
  await tellPeople(about(inside), {
    to: [person],
    kind: "roles_changed",
    title: `You are no longer on ${project.name}`,
    // The project is closed to them now.
    path: "/",
  })
}

// Removes a student, an observer or a mentor. Only the leader, who cannot
// remove themselves or the supervisor.
export async function removePerson({
  ctx,
  input: { projectId, personId },
}: {
  ctx: ActionContext
  input: { projectId: string; personId: string }
}): Promise<void> {
  await changeProject({ ctx, projectId, leaderOnly: true }, async (inside) => {
    const { person, roles } = await memberOf(inside, personId)

    if (roles.includes("PL") || roles.includes("SUP")) {
      throw cannotLeave()
    }

    await takeOff(inside, person)
  })
}

// The actor leaves the project. The leader and the supervisor cannot.
export async function leaveProject({
  ctx,
  input: { projectId },
}: {
  ctx: ActionContext
  input: { projectId: string }
}): Promise<void> {
  await changeProject({ ctx, projectId }, async (inside) => {
    if (inside.isLeader || inside.roles.includes("SUP")) {
      throw cannotLeave()
    }

    await takeOff(inside, await personOf(inside.transaction, inside.actor))
  })
}

// Makes another accepted student the leader, for when the leader leaves the
// team or hands over. Only the confirmed supervisor. Both change together with
// the project locked, so there is always exactly one leader. The project stays
// in its workspace.
export async function nameLeader({
  ctx,
  input: { projectId, ...input },
}: {
  ctx: ActionContext
  input: LeaderFields & { projectId: string }
}): Promise<void> {
  await changeProject({ ctx, projectId }, async (inside) => {
    const { transaction, actor, project } = inside
    const request = await confirmedRequestOf(transaction, projectId)

    if (request) {
      await lockRequest(transaction, request.id)
    }

    if (
      !(await isConfirmedSupervisor(transaction, {
        projectId,
        personId: actor,
      }))
    ) {
      throw namesNoLeader()
    }

    const parsed = leaderFields.safeParse(input)

    if (!parsed.success) {
      throw invalidInput(parsed.error)
    }

    const { leaderId, leaves, roles } = parsed.data
    const old = (await leaderOf(transaction, projectId))!
    const held = await rolesOn(transaction, leaderId, projectId)

    if (leaderId === old.id || !held.some(isStudentRole)) {
      throw wrongField("leaderId", "Choose the new leader.")
    }

    const next = await personOf(transaction, leaderId)

    if (leaves === "yes") {
      await takeOff(inside, old)
    } else {
      await setRolesOn(transaction, {
        actor,
        person: old,
        projectId,
        roles: [...new Set(roles)],
      })
    }

    await setRolesOn(transaction, {
      actor,
      person: next,
      projectId,
      roles: ["PL", ...held],
    })
    await tellPeople(about(inside), {
      to: await everyoneOn(transaction, projectId),
      kind: "leader_changed",
      title: `${next.name} now leads ${project.name}`,
      path: projectPath(projectId),
    })
  })
}
