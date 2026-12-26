import type { ActionContext } from "@imhogen/engine/context"
import type { Reader } from "@imhogen/engine/permissions"
import { systemActor } from "@imhogen/engine/system"
import {
  and,
  asc,
  count,
  desc,
  eq,
  inArray,
  isNull,
  ne,
  notExists,
  or,
  sql,
  type SQL,
} from "drizzle-orm"
import { alias, type AnyPgColumn } from "drizzle-orm/pg-core"

import {
  people,
  personProjectRoles,
  projects,
  studentRoles,
  supervisorGroups,
  supervisorListPeople,
  supervisorRequests,
  type SupervisorRequest,
} from "@/db/schema"
import type { ImhogenReason, TeamKind } from "@/db/supervisor-lists"
import { inboxOf, isUniversityEmail } from "@/lib/email-address"
import { groupShortName } from "@/lib/groups"
import { waitedText } from "@/lib/working-days"
import { isStaff } from "@/server/staff/is-staff"

import { groupsOf, type Group } from "./groups-of"
import { inboxIn } from "./inbox-in"
import { requestNotFound } from "./supervisor-errors"

const DECIDED_SHOWN = 20

type Seen = {
  id: string
  project: { name: string; code: string }
  supervisor: { name: string; email: string; phone: string | null }
}

export type WaitingRequest = Seen & {
  teamKind: TeamKind
  // The department or association, such as "Mechanical, KNUST".
  group?: string
  students: string[]
  // Only for a course: whether the supervisor's email is the university's.
  isUniversityEmail?: boolean
  askedAt: Date
  // "3 working days".
  waited: string
  imhogenReason: ImhogenReason | null
  // What confirming asks of this person. Nothing of IMHOGEN's staff, or when
  // the supervisor is on the group's list already.
  asks: { title: boolean; isOnStaff: boolean }
}

export type DecidedRequest = Seen & {
  // Set when it was refused.
  reason?: string
  decidedAt: Date
  // Empty when the app confirmed them from a list.
  decidedBy?: string
}

export type RequestsSeen = {
  // Staff see what waits for IMHOGEN and what waits for a contact; a contact
  // sees only what waits for them. Someone who is both sees what staff see.
  isStaff: boolean
  forImhogen: WaitingRequest[]
  forContact: WaitingRequest[]
  decided: DecidedRequest[]
  // How many wait for this person, as countRequests gives it.
  count: number
}

type Viewer = {
  isStaff: boolean
  // Holds for the requests they may see, waiting or decided.
  sees: SQL | undefined
}

// Holds for the projects this person holds no role on, by account or by inbox.
export function notOnTeam(
  database: Reader,
  projectId: AnyPgColumn,
  { actor, inbox }: { actor: string; inbox: string }
): SQL {
  return notExists(
    database
      .select({ personId: personProjectRoles.personId })
      .from(personProjectRoles)
      .innerJoin(people, eq(people.id, personProjectRoles.personId))
      .where(
        and(
          eq(personProjectRoles.projectId, projectId),
          or(eq(people.id, actor), eq(inboxIn(people.email), inbox))
        )
      )
  )
}

// Which requests this person may see. Nothing for someone who is neither
// IMHOGEN's staff nor a contact. Never one of a team they are on, or one that
// asks for them, by account or by inbox: the same as who may decide.
async function viewerOf({
  database,
  actor,
}: ActionContext): Promise<Viewer | undefined> {
  const [staff, groups, [person]] = await Promise.all([
    isStaff(database, actor),
    groupsOf(database, actor),
    database
      .select({ email: people.email })
      .from(people)
      .where(eq(people.id, actor)),
  ])

  if (!person || (!staff && groups.length === 0)) {
    return undefined
  }

  const inbox = inboxOf(person.email)

  return {
    isStaff: staff,
    sees: and(
      notOnTeam(database, supervisorRequests.projectId, { actor, inbox }),
      ne(inboxIn(supervisorRequests.supervisorEmail), inbox),
      staff
        ? undefined
        : and(
            inArray(
              supervisorRequests.groupId,
              groups.map(({ id }) => id)
            ),
            // What went to IMHOGEN is no longer theirs, decided or not.
            sql`${supervisorRequests.waitsFor} IS DISTINCT FROM 'imhogen'`
          )
    ),
  }
}

// How many requests wait for this person, for the menu. For staff, only what
// waits for IMHOGEN. Nothing for someone who confirms no supervisors.
export async function countRequests({
  ctx,
}: {
  ctx: ActionContext
}): Promise<number> {
  const viewer = await viewerOf(ctx)

  if (!viewer) {
    return 0
  }

  const [found] = await ctx.database
    .select({ waiting: count() })
    .from(supervisorRequests)
    .where(
      and(
        viewer.sees,
        eq(supervisorRequests.status, "waiting"),
        eq(supervisorRequests.waitsFor, viewer.isStaff ? "imhogen" : "contact")
      )
    )

  return found?.waiting ?? 0
}

// The students of each project by name, and nothing else about them.
export async function studentsOf(database: Reader, projectIds: string[]) {
  const rows = await database
    .select({
      projectId: personProjectRoles.projectId,
      name: people.name,
    })
    .from(personProjectRoles)
    .innerJoin(people, eq(people.id, personProjectRoles.personId))
    .where(
      and(
        inArray(personProjectRoles.projectId, projectIds),
        inArray(personProjectRoles.role, [...studentRoles])
      )
    )
    // Once each, however many roles they hold.
    .groupBy(personProjectRoles.projectId, people.id, people.name)
    .orderBy(asc(people.name), asc(people.id))

  return (projectId: string) =>
    rows.filter((row) => row.projectId === projectId).map(({ name }) => name)
}

// Whether a request's supervisor is on its group's list.
async function listedIn(database: Reader, groupIds: string[]) {
  const rows = await database
    .select({
      groupId: supervisorListPeople.groupId,
      email: supervisorListPeople.email,
    })
    .from(supervisorListPeople)
    .where(
      and(
        inArray(supervisorListPeople.groupId, groupIds),
        isNull(supervisorListPeople.removedAt)
      )
    )

  return ({ groupId, supervisorEmail }: SupervisorRequest) =>
    rows.some((row) => row.groupId === groupId && row.email === supervisorEmail)
}

const seen = (request: SupervisorRequest, project: Seen["project"]): Seen => ({
  id: request.id,
  project,
  supervisor: {
    name: request.supervisorName,
    email: request.supervisorEmail,
    phone: request.supervisorPhone,
  },
})

const projectShown = { name: projects.name, code: projects.requestId }

async function waitingOf(
  database: Reader,
  viewer: Viewer,
  now: Date
): Promise<WaitingRequest[]> {
  const rows = await database
    .select({
      request: supervisorRequests,
      project: projectShown,
      group: supervisorGroups,
    })
    .from(supervisorRequests)
    .innerJoin(projects, eq(projects.id, supervisorRequests.projectId))
    .leftJoin(
      supervisorGroups,
      eq(supervisorGroups.id, supervisorRequests.groupId)
    )
    .where(and(viewer.sees, eq(supervisorRequests.status, "waiting")))
    .orderBy(asc(supervisorRequests.askedAt), asc(projects.requestId))

  const [students, isListed] = await Promise.all([
    studentsOf(
      database,
      rows.map(({ request }) => request.projectId)
    ),
    listedIn(
      database,
      rows.flatMap(({ request }) => request.groupId ?? [])
    ),
  ])

  const hasUniversityEmail = (
    request: SupervisorRequest,
    group: Group | null
  ) => isUniversityEmail(request.supervisorEmail, group?.emailDomains ?? [])

  return rows.map(({ request, project, group }) => {
    const isCourse = request.teamKind === "university_course"
    const isTheirs = isCourse && hasUniversityEmail(request, group)
    const asksContact = !viewer.isStaff && !isListed(request)

    return {
      ...seen(request, project),
      teamKind: request.teamKind,
      group: group ? groupShortName(group) : undefined,
      students: students(request.projectId),
      isUniversityEmail: isCourse ? isTheirs : undefined,
      askedAt: request.askedAt,
      waited: waitedText(request.askedAt, now),
      imhogenReason: request.imhogenReason,
      asks: {
        title: asksContact,
        isOnStaff: asksContact && isCourse && !isTheirs,
      },
    }
  })
}

async function decidedOf(
  database: Reader,
  viewer: Viewer
): Promise<DecidedRequest[]> {
  const decider = alias(people, "decider")

  const rows = await database
    .select({
      request: supervisorRequests,
      project: projectShown,
      decider: { id: decider.id, name: decider.name },
    })
    .from(supervisorRequests)
    .innerJoin(projects, eq(projects.id, supervisorRequests.projectId))
    .innerJoin(decider, eq(decider.id, supervisorRequests.decidedBy))
    .where(
      and(
        viewer.sees,
        inArray(supervisorRequests.status, ["confirmed", "refused"])
      )
    )
    // Two decided at the same moment, as by the seed, are in the order of their
    // projects' IDs.
    .orderBy(
      desc(supervisorRequests.decidedAt),
      desc(projects.requestId),
      desc(supervisorRequests.id)
    )
    .limit(DECIDED_SHOWN)

  return rows.map(({ request, project, decider: by }) => ({
    ...seen(request, project),
    reason: request.reason ?? undefined,
    // The database keeps the day with who decided, or neither.
    decidedAt: request.decidedAt!,
    decidedBy:
      by.id === systemActor && request.status === "confirmed"
        ? undefined
        : by.name,
  }))
}

// The requests this person may see: what waits, the longest wait first, and the
// latest decided. Anyone who confirms no supervisors is answered as if there
// were nothing here.
export async function listRequests({
  ctx,
  now = new Date(),
}: {
  ctx: ActionContext
  now?: Date
}): Promise<RequestsSeen> {
  const viewer = await viewerOf(ctx)

  if (!viewer) {
    throw requestNotFound()
  }

  const [waiting, decided] = await Promise.all([
    waitingOf(ctx.database, viewer, now),
    decidedOf(ctx.database, viewer),
  ])

  const forImhogen = waiting.filter(({ imhogenReason }) => imhogenReason)
  const forContact = waiting.filter(({ imhogenReason }) => !imhogenReason)

  return {
    isStaff: viewer.isStaff,
    forImhogen,
    forContact,
    decided,
    count: (viewer.isStaff ? forImhogen : forContact).length,
  }
}
