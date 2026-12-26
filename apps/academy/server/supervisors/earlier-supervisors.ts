import type { Reader } from "@imhogen/engine/permissions"
import { and, asc, eq, inArray, min, sql } from "drizzle-orm"

import {
  projectInvitations,
  supervisorLog,
  supervisorRequests,
} from "@/db/schema"

export type EarlierSupervisor = {
  // Their request's.
  id: string
  name: string
  // The day they accepted, and the day their place ended.
  from: Date
  to: Date
}

// Those who supervised a project before, the first one first. It never says why
// they stopped, and leaves out whoever was asked and never accepted.
export async function earlierSupervisorsOf(
  database: Reader,
  projectId: string
): Promise<EarlierSupervisor[]> {
  const rows = await database
    .select({
      id: supervisorRequests.id,
      name: supervisorRequests.supervisorName,
      from: min(projectInvitations.answeredAt),
      to: supervisorLog.createdAt,
    })
    .from(supervisorRequests)
    .innerJoin(
      supervisorLog,
      and(
        eq(supervisorLog.requestId, supervisorRequests.id),
        inArray(supervisorLog.action, ["request_withdrawn", "request_refused"])
      )
    )
    // The invitation they accepted while this request stood: the same person may
    // have supervised twice.
    .innerJoin(
      projectInvitations,
      and(
        eq(projectInvitations.projectId, supervisorRequests.projectId),
        eq(projectInvitations.kind, "supervisor"),
        eq(projectInvitations.status, "accepted"),
        eq(projectInvitations.email, supervisorRequests.supervisorEmail),
        sql`${projectInvitations.answeredAt} BETWEEN ${supervisorRequests.askedAt} AND ${supervisorLog.createdAt}`
      )
    )
    .where(
      and(
        eq(supervisorRequests.projectId, projectId),
        inArray(supervisorRequests.status, ["withdrawn", "refused"])
      )
    )
    .groupBy(supervisorRequests.id, supervisorLog.createdAt)
    .orderBy(asc(min(projectInvitations.answeredAt)))

  // An accepted invitation always has its day.
  return rows.map(({ from, ...row }) => ({ ...row, from: from! }))
}
