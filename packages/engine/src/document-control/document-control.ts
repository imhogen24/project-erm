import { and, asc, count, eq, inArray } from "drizzle-orm"

import { getApp, isClientRole } from "../app/app-definition"
import type { Database } from "../db"
import {
  auditLog,
  people,
  personProjectRoles,
  projects,
  toolRecords,
} from "../db/schema"
import { roleAllows, writingRoles } from "../permissions/permissions"
import { getRecord } from "../records/get-record"
import type { LockedCopy } from "../records/record-group"
import type { AppRole } from "../register"
import { systemActor } from "../system/system"

// `role` and `department` are empty when the person no longer holds a fitting
// role on the project.
export type Signer = {
  personId: string
  name: string
  role: AppRole | null
  department: string | null
}

// The block at the top of every tool. It is worked out from the record, the
// project and the assignments, never stored and never written by anyone.
export type DocumentControl = {
  requestId: string
  preparedBy: Signer | null
  checkedBy: Signer | null
  startedAt: Date
  completedAt: Date | null
  durationSeconds: number | null
  // When a reviewer last acted on a submission, approving it or rejecting it.
  // Empty until the first review.
  checkedAt: Date | null
  approvedAt: Date | null
  // 1, plus one for every rejection and one for every change request that
  // reopened the locked record and saw it locked again.
  iteration: number
}

type Assigned = { personId: string; name: string; role: AppRole }

function signer(personId: string, name: string, role: AppRole | null): Signer {
  return {
    personId,
    name,
    role,
    department:
      role === null ? null : (getApp().departments?.get(role) ?? null),
  }
}

// The first of these roles, in their order, that the person holds on the
// project. The assignments come back in no fixed order, so they never decide.
function firstHeld(
  assigned: Assigned[],
  personId: string,
  fitting: readonly AppRole[]
): AppRole | undefined {
  const held = new Set(
    assigned.flatMap((entry) =>
      entry.personId === personId ? [entry.role] : []
    )
  )

  return fitting.find((role) => held.has(role))
}

// The one person assigned to any of these roles, with the first of them they
// hold, or undefined when there is nobody or more than one.
function onlyHolder(assigned: Assigned[], fitting: readonly AppRole[]) {
  const holders = assigned.filter((entry) => fitting.includes(entry.role))
  const ids = new Set(holders.map((entry) => entry.personId))

  if (ids.size !== 1) {
    return undefined
  }

  const { personId, name } = holders[0]!

  return signer(personId, name, firstHeld(assigned, personId, fitting) ?? null)
}

// A person who acted on the record, with the first of these roles they still
// hold on the project. Their name stays when they are no longer assigned.
function actedBy(
  assigned: Assigned[],
  names: Map<string, string>,
  personId: string,
  fitting: readonly AppRole[]
): Signer {
  return signer(
    personId,
    names.get(personId) ?? "",
    firstHeld(assigned, personId, fitting) ?? null
  )
}

// Who prepared and who checked, the request ID and the times. While a record
// is a draft, the preparer is the one person assigned to the tool's writing
// role, the client aside; from submit on, the person who submitted. Until it
// is approved, the checker is whoever holds the app's `checker` role, such as
// the ERM's PM; from approval on, the person who approved. Reading it needs
// read access to the record. With `copy`, it is that of the record as it was locked
// then.
export async function getDocumentControl(
  database: Database,
  actor: string,
  recordId: string,
  copy?: Omit<LockedCopy, "recordId" | "payload">
): Promise<DocumentControl> {
  const now = await getRecord({
    ctx: { database, actor },
    input: { recordId },
  })

  const record = copy
    ? {
        ...now,
        state: "locked" as const,
        submittedBy: copy.submittedBy,
        approvedBy: copy.approvedBy,
        approvedAt: copy.approvedAt,
        lockedAt: copy.approvedAt,
      }
    : now

  const [project] = await database
    .select({ requestId: projects.requestId, startedAt: toolRecords.createdAt })
    .from(toolRecords)
    .innerJoin(projects, eq(projects.id, toolRecords.projectId))
    .where(eq(toolRecords.id, recordId))

  const assigned = await database
    .select({
      personId: personProjectRoles.personId,
      name: people.name,
      role: personProjectRoles.role,
    })
    .from(personProjectRoles)
    .innerJoin(people, eq(people.id, personProjectRoles.personId))
    .where(eq(personProjectRoles.projectId, record.projectId))

  const actors = [record.submittedBy, record.approvedBy].filter(
    (id): id is string => id !== null
  )

  const names = new Map(
    actors.length === 0
      ? []
      : (
          await database
            .select({ id: people.id, name: people.name })
            .from(people)
            .where(inArray(people.id, actors))
        ).map((person) => [person.id, person.name])
  )

  const { roles, checker } = getApp()
  const writers = writingRoles(record.toolId)

  // The same rule as the Approve button, so a role that only reads the tool
  // but approves it anyway, such as the PM on D1.2 and D1.4, counts.
  const approvers = roles.filter((role) =>
    roleAllows([role], record.toolId, "approve")
  )

  let preparedBy: Signer | null = null

  // A tool only the client writes, such as D1.1, is prepared by the client.
  const staffWriters = writers.filter((role) => !isClientRole(role))

  if (record.state !== "draft" && record.submittedBy) {
    preparedBy = actedBy(assigned, names, record.submittedBy, writers)
  } else {
    preparedBy =
      onlyHolder(assigned, staffWriters.length > 0 ? staffWriters : writers) ??
      null
  }

  let checkedBy: Signer | null = null
  const approved = record.state === "approved" || record.state === "locked"

  // A record locked by the system, such as D1.1 when the client's form comes
  // in, was checked by nobody.
  if (approvers.length === 0 || record.approvedBy === systemActor) {
    checkedBy = null
  } else if (approved && record.approvedBy) {
    checkedBy = actedBy(assigned, names, record.approvedBy, approvers)
  } else {
    // Until then, the one who will check it: the app's checker where that role
    // approves, such as the ERM's PM, otherwise the approving role's holder,
    // such as the LE on D7.1.
    checkedBy =
      onlyHolder(
        assigned,
        checker && approvers.includes(checker) ? [checker] : approvers
      ) ?? null
  }

  // Every state move of the record, oldest first. A review is a move out of
  // submitted by someone other than who submitted it, or any approval; a
  // submitter taking their own work back is not one. A review back to draft is
  // a rejection, and each one starts a new iteration.
  const moves = await database
    .select({
      by: auditLog.actorId,
      from: auditLog.oldValue,
      to: auditLog.newValue,
      at: auditLog.createdAt,
    })
    .from(auditLog)
    .where(
      and(
        eq(auditLog.recordId, recordId),
        eq(auditLog.action, "transitioned"),
        eq(auditLog.field, "state")
      )
    )
    .orderBy(asc(auditLog.createdAt))

  let submitter: string | null = null
  let checkedAt: Date | null = null
  let rejections = 0

  const approvedAt = approved ? record.approvedAt : null

  // A copy, and a record that was put back as one, is locked as of its approval.
  // What was done to the record after that is not about it.
  const until =
    approvedAt && record.lockedAt?.getTime() === approvedAt.getTime()
      ? approvedAt
      : undefined

  for (const move of moves) {
    if (until && move.at > until) {
      break
    }

    if (move.to === "submitted") {
      submitter = move.by
    } else if (
      move.from === "submitted" &&
      (move.to === "approved" || move.by !== submitter)
    ) {
      checkedAt = move.at
      rejections += move.to === "draft" ? 1 : 0
    }
  }

  // A locked record reopened by an approved change request, and locked again,
  // is a new version too. Locking it again is what marks the request applied.
  const [changes] = await database
    .select({ applied: count() })
    .from(auditLog)
    .where(
      and(
        eq(auditLog.recordId, recordId),
        eq(auditLog.action, "change_applied")
      )
    )

  // An approval is a check, even one with no line in the audit log, unless
  // nobody checked it.
  if (checkedBy && approvedAt && (!checkedAt || approvedAt > checkedAt)) {
    checkedAt = approvedAt
  }

  const startedAt = project!.startedAt
  const completedAt = record.state === "locked" ? record.lockedAt : null

  return {
    requestId: project!.requestId,
    preparedBy,
    checkedBy,
    startedAt,
    completedAt,
    durationSeconds:
      completedAt === null
        ? null
        : Math.round((completedAt.getTime() - startedAt.getTime()) / 1000),
    checkedAt,
    approvedAt,
    iteration: 1 + rejections + (changes?.applied ?? 0),
  }
}
