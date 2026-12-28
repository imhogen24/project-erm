import type { Reader } from "@imhogen/engine/permissions"
import { and, count, desc, eq, inArray, isNull } from "drizzle-orm"

import {
  people,
  personProjectRoles,
  projects,
  supervisorGroups,
  voucherUses,
  vouchers,
} from "@/db/schema"
import { groupShortName } from "@/lib/groups"

// How many uses of each voucher are in force. One that is not in the answer has none.
export async function usesOf(
  database: Reader,
  voucherIds: readonly string[]
): Promise<ReadonlyMap<string, number>> {
  if (voucherIds.length === 0) {
    return new Map()
  }

  const rows = await database
    .select({ voucherId: voucherUses.voucherId, used: count() })
    .from(voucherUses)
    .where(
      and(
        inArray(voucherUses.voucherId, [...voucherIds]),
        isNull(voucherUses.takenBackAt)
      )
    )
    .groupBy(voucherUses.voucherId)

  return new Map(rows.map(({ voucherId, used }) => [voucherId, used]))
}

export type VoucherTeam = {
  id: string
  projectId: string
  requestId: string
  title: string
  leader: string
  usedAt: Date
}

// The projects that use a voucher now, the last one first, each with who leads it today.
export const teamsOf = (
  database: Reader,
  voucherId: string
): Promise<VoucherTeam[]> =>
  database
    .select({
      id: voucherUses.id,
      projectId: projects.id,
      requestId: projects.requestId,
      title: projects.name,
      leader: people.name,
      usedAt: voucherUses.usedAt,
    })
    .from(voucherUses)
    .innerJoin(projects, eq(projects.id, voucherUses.projectId))
    .innerJoin(
      personProjectRoles,
      and(
        eq(personProjectRoles.projectId, projects.id),
        eq(personProjectRoles.role, "PL")
      )
    )
    .innerJoin(people, eq(people.id, personProjectRoles.personId))
    .where(
      and(eq(voucherUses.voucherId, voucherId), isNull(voucherUses.takenBackAt))
    )
    .orderBy(desc(voucherUses.usedAt), desc(voucherUses.id))

// The department whose voucher settled a payment, such as "Mechanical, KNUST".
export async function voucherOfPayment(
  database: Reader,
  paymentId: string
): Promise<string | undefined> {
  const [found] = await database
    .select({ group: supervisorGroups })
    .from(voucherUses)
    .innerJoin(vouchers, eq(vouchers.id, voucherUses.voucherId))
    .innerJoin(supervisorGroups, eq(supervisorGroups.id, vouchers.groupId))
    .where(eq(voucherUses.paymentId, paymentId))

  return found && groupShortName(found.group)
}
