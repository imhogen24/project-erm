import { randomUUID } from "node:crypto"

import { eq } from "drizzle-orm"

import { projectDetails, vouchers } from "@/db/schema"
import { addStaff } from "@/server/staff/staff"
import { createVoucher } from "@/server/vouchers/save-voucher"

import { makeGroup, makePerson, makeStaff, withDatabase } from "./data"

const DAY_MS = 24 * 60 * 60 * 1000

const inDays = (days: number) =>
  new Date(Date.now() + days * DAY_MS).toISOString().slice(0, 10)

// Somebody of IMHOGEN who makes vouchers.
export async function newFinance() {
  const person = await makePerson("Efua Sackey", { setUp: false })

  await withDatabase((database) => addStaff(database, person.email, "Finance"))

  return person
}

// A voucher of a department of its own, which the project has picked.
export async function giveVoucher(projectId: string, finance: { id: string }) {
  const staff = await makePerson("Ama Owusu", { setUp: false })

  await makeStaff(staff.email)

  const group = await makeGroup(staff.id, {
    kind: "department",
    university: `University ${randomUUID().slice(0, 8)}`,
    department: "Mechanical",
    emailDomains: "university.example",
  })

  return withDatabase(async (database) => {
    await database
      .update(projectDetails)
      .set({
        groupId: group.id,
        groupName: null,
        teamKind: "university_course",
      })
      .where(eq(projectDetails.projectId, projectId))

    const { id } = await createVoucher({
      ctx: { database, actor: finance.id },
      input: {
        groupId: group.id,
        dialogId: randomUUID(),
        teams: "10",
        paymentReference: "BANK-1",
        paidOn: inDays(0),
        lastDay: inDays(200),
      },
    })

    const [voucher] = await database
      .select()
      .from(vouchers)
      .where(eq(vouchers.id, id))

    return { id, code: voucher!.code }
  })
}
