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
import { alias } from "drizzle-orm/pg-core"

import {
  people,
  projects,
  supervisorGroups,
  supervisorListPeople,
  supervisorReplacements,
  supervisorRequests,
  type SupervisorRequest,
} from "@/db/schema"
import type { ImhogenReason, TeamKind } from "@/db/supervisor-lists"
import { isUniversityEmail } from "@/lib/email-address"
import { groupShortName } from "@/lib/groups"
import { waitedText } from "@/lib/working-days"

import type { Group } from "./groups-of"
import { inboxIn } from "./inbox-in"
import {
  countReplacements,
  decidedReplacements,
  listReplacements,
  type ReplacementSeen,
} from "./read-replacements"
import { requestNotFound } from "./supervisor-errors"
import { deciderOf, notOnTeam, studentsOf } from "./viewer"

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
  // "Confirmed", or for a replacement who was chosen, unless it was refused.
  is: "confirmed" | "refused" | "replaced" | "not_replaced"
  result: string
  // Why, when it was refused.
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
  // The supervisors somebody else must be chosen for, or was asked for.
  toReplace: ReplacementSeen[]
  decided: DecidedRequest[]
  // How many wait for this person, as countRequests gives it.
  count: number
}

type Viewer = {
  isStaff: boolean
  // Holds for the requests they may see, waiting or decided.
  sees: SQL | undefined
}

// Which requests this person may see. Nothing for someone who is neither
// IMHOGEN's staff nor a contact. Never one of a team they are on, or one that
// asks for them, by account or by inbox: the same as who may decide.
async function viewerOf(ctx: ActionContext): Promise<Viewer | undefined> {
  const decider = await deciderOf(ctx)

  return (
    decider && {
      isStaff: decider.isStaff,
      sees: and(
        notOnTeam(ctx.database, supervisorRequests.projectId, decider),
        ne(inboxIn(supervisorRequests.supervisorEmail), decider.inbox),
        decider.isStaff
          ? undefined
          : and(
              inArray(supervisorRequests.groupId, decider.groupIds),
              // What went to IMHOGEN is no longer theirs, decided or not.
              sql`${supervisorRequests.waitsFor} IS DISTINCT FROM 'imhogen'`
            )
      ),
    }
  )
}

// How many supervisors wait for this person, for the menu: those to confirm and
// those to replace. For staff, only what waits for IMHOGEN. Nothing for someone who
// confirms no supervisors.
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

  return (found?.waiting ?? 0) + (await countReplacements(ctx))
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
        inArray(supervisorRequests.status, ["confirmed", "refused"]),
        // Whoever was chosen for a replacement is in its own row.
        or(
          eq(supervisorRequests.status, "refused"),
          notExists(
            database
              .select({ id: supervisorReplacements.id })
              .from(supervisorReplacements)
              .where(
                eq(supervisorReplacements.newRequestId, supervisorRequests.id)
              )
          )
        )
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
    is: request.status === "confirmed" ? "confirmed" : "refused",
    result: request.status === "confirmed" ? "Confirmed" : "Refused",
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

  const [waiting, toReplace, decided, replaced] = await Promise.all([
    waitingOf(ctx.database, viewer, now),
    listReplacements(ctx, now),
    decidedOf(ctx.database, viewer),
    decidedReplacements(ctx, DECIDED_SHOWN),
  ])

  const forImhogen = waiting.filter(({ imhogenReason }) => imhogenReason)
  const forContact = waiting.filter(({ imhogenReason }) => !imhogenReason)

  return {
    isStaff: viewer.isStaff,
    forImhogen,
    forContact,
    toReplace,
    decided: [...decided, ...replaced]
      // Two at the same moment stay in the order they were read in.
      .toSorted((one, other) => +other.decidedAt - +one.decidedAt)
      .slice(0, DECIDED_SHOWN),
    count:
      (viewer.isStaff ? forImhogen : forContact).length +
      toReplace.filter(
        ({ waitsFor }) => !viewer.isStaff || waitsFor === "imhogen"
      ).length,
  }
}
