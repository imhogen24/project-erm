import type { Transaction } from "@imhogen/engine/audit"
import { isUuid } from "@imhogen/engine/fields/is-uuid"
import type { Reader } from "@imhogen/engine/permissions"
import { and, eq, sql } from "drizzle-orm"

import {
  people,
  supervisorGroups,
  supervisorLog,
  supervisorRequests,
  type SupervisorRequest,
} from "@/db/schema"

import { endSupervisorsPlace } from "./end-supervisors-place"
import { requestNotFound } from "./supervisor-errors"

// Everything that changes a group's requests, its contacts or its list locks
// the group first and the request after it, always in that order, so two of
// them never wait for each other. Asking for a supervisor only shares the
// group's lock: many teams may ask at once.
export async function lockGroup(
  transaction: Transaction,
  groupId: string,
  strength: "no key update" | "share" = "no key update"
) {
  const [group] = await transaction
    .select()
    .from(supervisorGroups)
    .where(eq(supervisorGroups.id, groupId))
    .for(strength)

  return group
}

// The request as it is once nobody else is changing it, with its group.
export async function lockRequest(transaction: Transaction, requestId: string) {
  const [found] = isUuid(requestId)
    ? await transaction
        .select({ groupId: supervisorRequests.groupId })
        .from(supervisorRequests)
        .where(eq(supervisorRequests.id, requestId))
    : []

  if (!found) {
    throw requestNotFound()
  }

  const group = found.groupId
    ? await lockGroup(transaction, found.groupId)
    : undefined

  const [request] = await transaction
    .select()
    .from(supervisorRequests)
    .where(eq(supervisorRequests.id, requestId))
    .for("no key update")

  return { request: request!, group }
}

export async function confirmedRequestOf(database: Reader, projectId: string) {
  const [request] = await database
    .select()
    .from(supervisorRequests)
    .where(
      and(
        eq(supervisorRequests.projectId, projectId),
        eq(supervisorRequests.status, "confirmed")
      )
    )

  return request
}

// The confirmed account with this email, for the person a log line is about.
export async function accountWith(
  transaction: Transaction,
  email: string
): Promise<string | undefined> {
  const [person] = await transaction
    .select({ id: people.id })
    .from(people)
    .where(
      and(
        sql`lower(${people.email}) = ${email.toLowerCase()}`,
        eq(people.emailVerified, true)
      )
    )
    .limit(1)

  return person?.id
}

const placeOf = ({
  status,
  waitsFor,
  imhogenReason,
  remindersSent,
}: Pick<
  SupervisorRequest,
  "status" | "waitsFor" | "imhogenReason" | "remindersSent"
>) => ({
  status,
  waitsFor,
  imhogenReason,
  remindersSent,
})

// The first log line of a request.
export async function logAsked(
  transaction: Transaction,
  request: SupervisorRequest
): Promise<void> {
  await transaction.insert(supervisorLog).values({
    groupId: request.groupId,
    requestId: request.id,
    actorId: request.askedBy,
    action: "request_asked",
    personId: await accountWith(transaction, request.supervisorEmail),
    newValue: {
      ...placeOf(request),
      teamKind: request.teamKind,
      supervisorName: request.supervisorName,
      supervisorEmail: request.supervisorEmail,
      supervisorPhone: request.supervisorPhone,
      ...(request.keepsRequestId && {
        keepsRequestId: request.keepsRequestId,
      }),
    },
    createdAt: request.askedAt,
  })
}

type Change = {
  actor: string
  now: Date
  action:
    | "request_reminded"
    | "request_moved"
    | "request_confirmed"
    | "request_refused"
    | "request_withdrawn"
  // The words people read, kept in the log line.
  reason?: string
  set: Partial<
    Pick<
      SupervisorRequest,
      | "status"
      | "waitsFor"
      | "imhogenReason"
      | "movedAt"
      | "remindersSent"
      | "decidedBy"
      | "decidedAt"
      | "reason"
    >
  >
}

// Changes a locked request and writes its log line. Once it is refused or
// withdrawn, for whatever reason, the supervisor's place on the project ends in
// the same transaction. It never locks the project's row: asking for a
// supervisor locks the project first and the group after it.
export async function changeRequest(
  transaction: Transaction,
  request: SupervisorRequest,
  { actor, now, action, reason, set }: Change
): Promise<SupervisorRequest> {
  const [changed] = await transaction
    .update(supervisorRequests)
    .set(set)
    .where(eq(supervisorRequests.id, request.id))
    .returning()

  await transaction.insert(supervisorLog).values({
    groupId: request.groupId,
    requestId: request.id,
    actorId: actor,
    action,
    personId: await accountWith(transaction, request.supervisorEmail),
    reason,
    oldValue: placeOf(request),
    newValue: placeOf(changed!),
    createdAt: now,
  })

  if (changed!.status === "refused" || changed!.status === "withdrawn") {
    await endSupervisorsPlace(transaction, {
      projectId: request.projectId,
      actor,
      now,
    })
  }

  return changed!
}

// Confirms a locked request, or refuses it with a reason.
export function decide(
  transaction: Transaction,
  request: SupervisorRequest,
  {
    actor,
    now,
    refusedBecause,
  }: { actor: string; now: Date; refusedBecause?: string }
): Promise<SupervisorRequest> {
  const refused = refusedBecause !== undefined

  return changeRequest(transaction, request, {
    actor,
    now,
    action: refused ? "request_refused" : "request_confirmed",
    reason: refusedBecause,
    set: {
      status: refused ? "refused" : "confirmed",
      decidedBy: actor,
      decidedAt: now,
      reason: refusedBecause ?? null,
    },
  })
}
