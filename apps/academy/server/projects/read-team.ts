import type { ActionContext } from "@imhogen/engine/context"
import { and, asc, eq, inArray, ne } from "drizzle-orm"

import {
  people,
  personProjectRoles,
  projectInvitations,
  roles as allRoles,
  studentRoles,
  type ProjectInvitation,
  type Role,
} from "@/db/schema"
import type { ImhogenReason } from "@/db/supervisor-lists"
import { inboxOf } from "@/lib/email-address"
import type { InvitationKind, InvitationStatus } from "@/lib/invitation-fields"
import type { TeamRow } from "@/lib/team-row"
import { activeClientsOn } from "@/server/clients/open-as-client"
import { isConfirmedSupervisor } from "@/server/supervisors/confirmed-supervisor"
import {
  earlierSupervisorsOf,
  type EarlierSupervisor,
} from "@/server/supervisors/earlier-supervisors"
import {
  readTeamReplacement,
  type TeamReplacement,
} from "@/server/supervisors/read-team-replacement"
import { openReplacementOf } from "@/server/supervisors/replacements"
import { planIncludes } from "@/server/workspaces/plan-includes"

import { maySetSupervisor } from "./invite"
import { requestOn } from "./project-setup"
import { isActive, openProject } from "./with-project"

export type { TeamRow }

export type TeamSupervisor = {
  name: string
  email?: string
  // Only for the leader and the supervisor.
  phone?: string
  title?: string
  // The open invitation, to send again.
  invitationId?: string
  invite: { status: InvitationStatus; since: Date }
  confirmation:
    | { status: "confirmed" }
    | { status: "waiting"; waitsFor: "contact" | ImhogenReason }
    | { status: "refused"; reason: string }
}

export type TeamClients = {
  rows: TeamRow[]
  // Whether the plan in force includes the client portal.
  hasPortal: boolean
  // Only for the leader, on an active project, while the plan includes it.
  mayInvite: boolean
  // For the leader, also on a finished or closed project and after the plan ended.
  mayRemove: boolean
}

export type Team = {
  students: TeamRow[]
  coSupervisors: TeamRow[]
  observers: TeamRow[]
  clients: TeamClients
  supervisor?: TeamSupervisor
  replacement: TeamReplacement
  earlierSupervisors: EarlierSupervisor[]
  // What this person may do here, all none on a closed project.
  may: {
    changeTeam: boolean
    // Only while the plan includes several supervisors.
    inviteCoSupervisor: boolean
    // Ask someone else, or drop who was asked.
    changeSupervisor: boolean
    nameLeader: boolean
    leave: boolean
  }
}

const kindOf = (roles: readonly Role[]): InvitationKind => {
  if (roles.includes("SUP")) {
    return "supervisor"
  }

  if (roles.includes("CoSupervisor")) {
    return "co_supervisor"
  }

  if (roles.includes("Observer")) {
    return "observer"
  }

  return roles.includes("Mentor") ? "mentor" : "student"
}

const mayReadEmails = (roles: readonly Role[]) =>
  roles.some(
    (role) =>
      role === "SUP" ||
      role === "CoSupervisor" ||
      studentRoles.some((each) => each === role)
  )

// The invitation of each inbox that counts: the one that waits, of which there
// is only one, or else the latest. Never by their ids, which are random.
function latestOf(invitations: ProjectInvitation[]): ProjectInvitation[] {
  const pendingLast = invitations.toSorted(
    (one, other) =>
      Number(one.status === "pending") - Number(other.status === "pending")
  )

  return [
    ...new Map(pendingLast.map((each) => [inboxOf(each.email), each])).values(),
  ]
}

// The people on a project and those invited, with only what this person may
// see: an observer or a mentor gets no email address, and only the leader and
// the supervisor get the supervisor's phone.
export async function readTeam({
  ctx,
  input: { projectId },
  now = new Date(),
}: {
  ctx: ActionContext
  input: { projectId: string }
  now?: Date
}): Promise<Team> {
  const { database, actor } = ctx
  const opened = await openProject({ ctx, input: { projectId } })
  const { project, details, roles, isLeader } = opened

  const members = await database
    .select({
      id: people.id,
      name: people.name,
      email: people.email,
      role: personProjectRoles.role,
    })
    .from(personProjectRoles)
    .innerJoin(people, eq(people.id, personProjectRoles.personId))
    .where(eq(personProjectRoles.projectId, projectId))
    .orderBy(asc(people.name), asc(people.id))

  const invitations = await database
    .select()
    .from(projectInvitations)
    .where(
      and(
        eq(projectInvitations.projectId, projectId),
        ne(projectInvitations.kind, "supervisor"),
        inArray(projectInvitations.status, ["pending", "accepted", "declined"])
      )
    )
    .orderBy(asc(projectInvitations.invitedAt), asc(projectInvitations.id))

  const activeClients = await activeClientsOn(database, projectId)

  const isActiveNow = isActive(project)
  const emails = mayReadEmails(roles)
  const shown = (email: string) => (emails ? email : undefined)

  const clientRows: TeamRow[] = activeClients.map((client) => ({
    id: client.id,
    isOnProject: true,
    name: client.name,
    email: shown(client.email),
    roles: [],
    kind: "client",
    status: "accepted",
    since: client.addedAt,
  }))

  const onProject = [...Map.groupBy(members, ({ id }) => id).values()].map(
    (same): TeamRow => {
      const { id, name, email } = same[0]!

      const held = allRoles.filter((role) =>
        same.some((row) => row.role === role)
      )

      const accepted = invitations.findLast(
        ({ status, answeredBy }) => status === "accepted" && answeredBy === id
      )

      return {
        id,
        isOnProject: true,
        name,
        email: shown(email),
        roles: held,
        kind: kindOf(held),
        title: accepted?.title ?? undefined,
        status: "accepted",
        // The leader who made the project was never invited.
        since: accepted?.answeredAt ?? project.createdAt,
      }
    }
  )

  const invited = latestOf(invitations).flatMap((each): TeamRow[] => {
    const isHere =
      members.some(({ email }) => inboxOf(email) === inboxOf(each.email)) ||
      activeClients.some(({ email }) => inboxOf(email) === inboxOf(each.email))

    // An accepted one is a person above, or someone who left since.
    if (each.status === "accepted" || isHere) {
      return []
    }

    return [
      {
        id: each.id,
        isOnProject: false,
        name: each.name,
        email: shown(each.email),
        roles: each.roles,
        kind: each.kind,
        title: each.title ?? undefined,
        status: each.status,
        since: each.answeredAt ?? each.invitedAt,
      },
    ]
  })

  const rows = [...onProject, ...invited]

  const students = rows
    .filter(({ kind }) => kind === "student")
    // The leader first; the others stay in order.
    .toSorted(
      (one, other) =>
        Number(other.roles.includes("PL")) - Number(one.roles.includes("PL"))
    )

  const request = await requestOn(database, projectId)
  const isSupervisor = roles.includes("SUP")
  const replacement = await openReplacementOf(database, projectId)

  const hasClientPortal = await planIncludes(
    database,
    details.workspaceId,
    "clientPortal"
  )

  return {
    earlierSupervisors: await earlierSupervisorsOf(database, projectId),
    students,
    coSupervisors: rows.filter(({ kind }) => kind === "co_supervisor"),
    observers: rows.filter(
      ({ kind }) => kind === "observer" || kind === "mentor"
    ),
    clients: {
      rows: [
        ...clientRows,
        ...invited.filter(({ kind }) => kind === "client"),
      ],
      hasPortal: hasClientPortal,
      mayInvite: isLeader && isActiveNow && hasClientPortal,
      mayRemove: isLeader,
    },
    supervisor: request && {
      ...(await supervisorOf(ctx, request)),
      name: request.supervisorName,
      email: shown(request.supervisorEmail),
      phone:
        isLeader || isSupervisor
          ? (request.supervisorPhone ?? undefined)
          : undefined,
    },
    replacement: await readTeamReplacement(database, {
      opened,
      open: replacement,
      now,
    }),
    may: {
      changeTeam: isLeader && isActiveNow,
      inviteCoSupervisor:
        isLeader &&
        isActiveNow &&
        (await planIncludes(
          database,
          details.workspaceId,
          "severalSupervisors"
        )),
      changeSupervisor:
        isLeader &&
        isActiveNow &&
        maySetSupervisor(
          details.firstReadyAt,
          request,
          replacement !== undefined
        ),
      nameLeader:
        isActiveNow &&
        isSupervisor &&
        (await isConfirmedSupervisor(database, { projectId, personId: actor })),
      leave: isActiveNow && !isLeader && !isSupervisor,
    },
  }
}

type Request = NonNullable<Awaited<ReturnType<typeof requestOn>>>

function confirmationOf(request: Request): TeamSupervisor["confirmation"] {
  if (request.status === "confirmed") {
    return { status: "confirmed" }
  }

  return request.status === "refused"
    ? { status: "refused", reason: request.reason ?? "" }
    : { status: "waiting", waitsFor: request.imhogenReason ?? "contact" }
}

async function supervisorOf(
  { database }: ActionContext,
  request: Request
): Promise<
  Pick<TeamSupervisor, "title" | "invitationId" | "invite" | "confirmation">
> {
  // The invitation is made with the request, so it is the last to this email.
  const invitations = await database
    .select()
    .from(projectInvitations)
    .where(
      and(
        eq(projectInvitations.projectId, request.projectId),
        eq(projectInvitations.kind, "supervisor"),
        eq(projectInvitations.email, request.supervisorEmail)
      )
    )
    .orderBy(asc(projectInvitations.invitedAt), asc(projectInvitations.id))

  const [invitation] = latestOf(invitations)

  return {
    title: invitation?.title ?? undefined,
    invitationId: invitation?.status === "pending" ? invitation.id : undefined,
    invite: {
      status: invitation?.status ?? "withdrawn",
      since: invitation?.answeredAt ?? invitation?.invitedAt ?? request.askedAt,
    },
    confirmation: confirmationOf(request),
  }
}
