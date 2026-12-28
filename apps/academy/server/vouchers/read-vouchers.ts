import type { ActionContext } from "@imhogen/engine/context"
import { isUuid } from "@imhogen/engine/fields/is-uuid"
import type { Reader } from "@imhogen/engine/permissions"
import { matching } from "@imhogen/ui/lib/search-options"
import { and, desc, eq, gte, isNull } from "drizzle-orm"

import {
  people,
  projects,
  supervisorGroups,
  voucherHistory,
  vouchers,
  type Voucher,
} from "@/db/schema"
import { groupShortName } from "@/lib/groups"
import { dayOf } from "@/lib/project-calendar"
import {
  readCode,
  shownCode,
  voucherState,
  type VoucherChange,
  type VoucherState,
} from "@/lib/vouchers"
import { isFinance } from "@/server/staff/is-staff"
import { groupFor } from "@/server/supervisors/read-groups"

import { voucherNotFound } from "./voucher-errors"
import { teamsOf, usesOf, type VoucherTeam } from "./voucher-uses"

// Only finance staff see every voucher, and only they change one. Anyone else is
// answered as if there were nothing here.
export async function requireFinance(database: Reader, actor: string) {
  if (!(await isFinance(database, actor))) {
    throw voucherNotFound()
  }
}

export type ListedVoucher = Pick<
  Voucher,
  "id" | "code" | "teams" | "amountPesewas" | "lastDay"
> & { department: string; used: number; state: VoucherState }

// Every voucher, newest first, or those whose department, university or code fits
// `search`.
export async function listVouchers({
  ctx: { database, actor },
  input: { search },
  now = new Date(),
}: {
  ctx: ActionContext
  input: { search: string }
  now?: Date
}): Promise<ListedVoucher[]> {
  await requireFinance(database, actor)

  const rows = await database
    .select({ voucher: vouchers, group: supervisorGroups })
    .from(vouchers)
    .innerJoin(supervisorGroups, eq(supervisorGroups.id, vouchers.groupId))
    .orderBy(desc(vouchers.createdAt), desc(vouchers.id))

  const uses = await usesOf(
    database,
    rows.map(({ voucher }) => voucher.id)
  )

  const code = readCode(search)

  return rows
    .filter(({ voucher, group }) => {
      const option = {
        value: shownCode(voucher.code),
        label: groupShortName(group),
        detail: group.university ?? "",
      }

      return (
        voucher.code.includes(code) ||
        matching([option], search).found.length > 0
      )
    })
    .map(({ voucher, group }) => {
      const used = uses.get(voucher.id) ?? 0

      return {
        used,
        id: voucher.id,
        code: voucher.code,
        teams: voucher.teams,
        amountPesewas: voucher.amountPesewas,
        lastDay: voucher.lastDay,
        department: groupShortName(group),
        state: voucherState({ ...voucher, used }, dayOf(now)),
      }
    })
}

export type DepartmentOption = { id: string; name: string; university: string }

// The departments a voucher can be for. An association has none.
export async function listDepartments({
  ctx: { database, actor },
}: {
  ctx: ActionContext
}): Promise<DepartmentOption[]> {
  await requireFinance(database, actor)

  const groups = await database
    .select()
    .from(supervisorGroups)
    .where(eq(supervisorGroups.kind, "department"))

  return groups
    .map((group) => ({
      id: group.id,
      name: groupShortName(group),
      university: group.university ?? "",
    }))
    .toSorted((one, other) => one.name.localeCompare(other.name))
}

export type HistoryLine = VoucherChange & {
  id: string
  createdAt: Date
  who: string
}

export type OpenedVoucher = Voucher & {
  department: string
  state: VoucherState
  createdByName: string
  // The projects that use it, and how many they are.
  projects: VoucherTeam[]
  used: number
  // Newest first.
  history: HistoryLine[]
}

// One voucher with its history, for finance staff.
export async function openVoucher({
  ctx: { database, actor },
  input: { voucherId },
  now = new Date(),
}: {
  ctx: ActionContext
  input: { voucherId: string }
  now?: Date
}): Promise<OpenedVoucher> {
  await requireFinance(database, actor)

  // The id comes from the address, so it can be any text.
  if (!isUuid(voucherId)) {
    throw voucherNotFound()
  }

  const [found] = await database
    .select({
      voucher: vouchers,
      group: supervisorGroups,
      createdByName: people.name,
    })
    .from(vouchers)
    .innerJoin(supervisorGroups, eq(supervisorGroups.id, vouchers.groupId))
    .innerJoin(people, eq(people.id, vouchers.createdBy))
    .where(eq(vouchers.id, voucherId))

  if (!found) {
    throw voucherNotFound()
  }

  const history = await database
    .select({
      id: voucherHistory.id,
      action: voucherHistory.action,
      oldLastDay: voucherHistory.oldLastDay,
      newLastDay: voucherHistory.newLastDay,
      reason: voucherHistory.reason,
      createdAt: voucherHistory.createdAt,
      who: people.name,
      requestId: projects.requestId,
    })
    .from(voucherHistory)
    .leftJoin(projects, eq(projects.id, voucherHistory.projectId))
    .innerJoin(people, eq(people.id, voucherHistory.actorId))
    .where(eq(voucherHistory.voucherId, voucherId))
    .orderBy(desc(voucherHistory.createdAt), desc(voucherHistory.id))

  const { voucher } = found
  const teams = await teamsOf(database, voucherId)
  const used = (await usesOf(database, [voucherId])).get(voucherId) ?? 0

  return {
    ...voucher,
    history,
    used,
    projects: teams,
    department: groupShortName(found.group),
    state: voucherState({ ...voucher, used }, dayOf(now)),
    createdByName: found.createdByName,
  }
}

export type ContactVoucher = Pick<
  Voucher,
  "id" | "code" | "teams" | "lastDay"
> & { used: number }

// The vouchers of a group that are neither stopped nor expired, newest first, for its
// contact, who hands the code to the teams. One that is used up stays, so the contact
// knows why its code no longer works. IMHOGEN's staff open the same page and get none; anyone else is answered
// as if the group did not exist. What was paid is never in the answer.
export async function listContactVouchers({
  ctx: { database, actor },
  input: { groupId },
  now = new Date(),
}: {
  ctx: ActionContext
  input: { groupId: string }
  now?: Date
}): Promise<ContactVoucher[]> {
  const { asStaff } = await groupFor(database, actor, groupId)

  if (asStaff) {
    return []
  }

  const active = await database
    .select({
      id: vouchers.id,
      code: vouchers.code,
      teams: vouchers.teams,
      lastDay: vouchers.lastDay,
    })
    .from(vouchers)
    .where(
      and(
        eq(vouchers.groupId, groupId),
        isNull(vouchers.stoppedAt),
        gte(vouchers.lastDay, dayOf(now))
      )
    )
    .orderBy(desc(vouchers.createdAt), desc(vouchers.id))

  const uses = await usesOf(
    database,
    active.map(({ id }) => id)
  )

  return active.map((voucher) => ({
    ...voucher,
    used: uses.get(voucher.id) ?? 0,
  }))
}
