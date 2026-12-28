import { randomUUID } from "node:crypto"

import { eq } from "drizzle-orm"

import type { Database } from "@/db"
import { vouchers } from "@/db/schema"
import { dayOf } from "@/lib/project-calendar"
import { readCode } from "@/lib/vouchers"
import { createVoucher, stopVoucher } from "@/server/vouchers/save-voucher"

import { finance } from "./seed-data"
import type { GroupIds, IdOf } from "./seed-supervisors"

const DAY_MS = 24 * 60 * 60 * 1000

const samples: {
  code: string
  teams: string
  paymentReference: string
  paidDaysAgo: number
  stopReason?: string
}[] = [
  {
    code: "HW3N-8TBC-6PYE",
    teams: "12",
    paymentReference: "BANK-2026-1042",
    paidDaysAgo: 30,
    stopReason:
      "The department paid twice, and asked for this one to be stopped.",
  },
  {
    code: "K7QW-4MZT-9RXA",
    teams: "10",
    paymentReference: "BANK-2026-1187",
    paidDaysAgo: 3,
  },
]

function oneYearAfter(day: string): string {
  const date = day.slice(4)

  return `${Number(day.slice(0, 4)) + 1}${date === "-02-29" ? "-02-28" : date}`
}

// The two vouchers of Mechanical at KNUST, made as the app makes them on the day they
// were paid. One whose code is there already is left alone.
export async function seedVouchers(
  database: Database,
  idOf: IdOf,
  { knustMechanical: groupId }: Pick<GroupIds, "knustMechanical">,
  now = new Date()
) {
  const ctx = { database, actor: await idOf(finance.email) }

  for (const sample of samples) {
    const code = readCode(sample.code)
    const paid = new Date(now.getTime() - sample.paidDaysAgo * DAY_MS)

    const [existing] = await database
      .select({ id: vouchers.id })
      .from(vouchers)
      .where(eq(vouchers.code, code))

    if (existing) {
      continue
    }

    const { id: voucherId } = await createVoucher({
      ctx,
      input: {
        groupId,
        dialogId: randomUUID(),
        teams: sample.teams,
        paymentReference: sample.paymentReference,
        paidOn: dayOf(paid),
        lastDay: oneYearAfter(dayOf(now)),
      },
      now: paid,
      makeCode: () => code,
    })

    if (sample.stopReason) {
      await stopVoucher({
        ctx,
        input: { voucherId, reason: sample.stopReason },
      })
    }
  }
}
