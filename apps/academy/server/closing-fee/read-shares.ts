import type { Reader } from "@imhogen/engine/permissions"
import { and, eq, gt, inArray, sql } from "drizzle-orm"

import type { ChargeState } from "@/db/closing-lists"
import { closingCharges, type ClosingPayment } from "@/db/schema"
import { pesewasText } from "@/lib/closing-payment"
import {
  nobodysText,
  sharesOf,
  sharesPaidText,
  type ShownShares,
} from "@/lib/closing-shares"
import {
  leaderOf,
  studentsOn,
  type ProjectPerson,
} from "@/server/projects/project-people"
import { studentsIn } from "@/server/plans/workspace-people"

import { ownerOf, type PaymentOwner } from "./payment-owner"
import { countsNow } from "./payment-rows"

export type PersonShare = {
  person: ProjectPerson
  paid: number
  share: number
}

// Who shares a payment: the students on the project's team, its leader first, or the
// students who are members of the workspace, its owner first. Then by name.
async function payersOf(
  database: Reader,
  owner: PaymentOwner
): Promise<ProjectPerson[]> {
  if ("workspaceId" in owner) {
    return studentsIn(database, owner.workspaceId)
  }

  const leader = await leaderOf(database, owner.projectId)
  const students = await studentsOn(database, owner.projectId)

  return [
    ...students.filter(({ id }) => id === leader?.id),
    ...students.filter(({ id }) => id !== leader?.id),
  ]
}

// The shares of a payment now. Inside a change the caller holds the project or the
// workspace, so the money stays as it is.
export async function sharesFor(
  database: Reader,
  payment: Pick<
    ClosingPayment,
    "id" | "projectId" | "workspaceId" | "amount" | "isSplit"
  >
): Promise<{ rows: PersonShare[]; paidCount: number; nobodys: number }> {
  if (!payment.isSplit) {
    return { rows: [], paidCount: 0, nobodys: 0 }
  }

  const team = await payersOf(database, ownerOf(payment))

  const money = await database
    .select({
      personId: closingCharges.personId,
      counted: sql<number>`sum(${countsNow})::int`,
    })
    .from(closingCharges)
    .where(and(eq(closingCharges.paymentId, payment.id), gt(countsNow, 0)))
    .groupBy(closingCharges.personId)

  const { rows, ...sums } = sharesOf({
    amount: payment.amount,
    team: team.map(({ id }) => id),
    counted: new Map(money.map(({ personId, counted }) => [personId, counted])),
  })

  return {
    ...sums,
    rows: rows.map(({ paid, share }, place) => ({
      person: team[place]!,
      paid,
      share,
    })),
  }
}

// Who has a charge in one of these states.
export async function payingNow(
  database: Reader,
  paymentId: string,
  states: ChargeState[]
): Promise<ReadonlySet<string>> {
  const charges = await database
    .select({ personId: closingCharges.personId })
    .from(closingCharges)
    .where(
      and(
        eq(closingCharges.paymentId, paymentId),
        inArray(closingCharges.state, states)
      )
    )

  return new Set(charges.map(({ personId }) => personId))
}

// The box Shares, and what this person's own share is while it waits.
export async function readShares(
  database: Reader,
  payment: ClosingPayment,
  actor: string
): Promise<{ shares: ShownShares; own?: string }> {
  const { rows, paidCount, nobodys } = await sharesFor(database, payment)
  const paying = await payingNow(database, payment.id, ["open", "waiting"])
  const own = rows.find(({ person }) => person.id === actor)

  return {
    shares: {
      heading: sharesPaidText(paidCount, rows.length),
      rows: rows.map(({ person, paid, share }) => ({
        id: person.id,
        student: person.name,
        share: pesewasText(paid > 0 ? paid : share),
        state:
          paid > 0 ? "paid" : paying.has(person.id) ? "checking" : "waiting",
      })),
      ...(nobodys > 0 && { nobodys: nobodysText(nobodys) }),
    },
    ...(own && own.share > 0 && { own: pesewasText(own.share) }),
  }
}
