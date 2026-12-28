import { cache } from "react"

import { PAYMENTS_PATH } from "@/lib/finance-payments"
import type { FinanceLink } from "@/lib/menu-links"
import { myContext, orNotFound } from "@/lib/projects"
import { VOUCHERS_PATH } from "@/lib/vouchers"
import { isFinance } from "@/server/staff/is-staff"
import { listContactVouchers } from "@/server/vouchers/read-vouchers"

// The links of the menu's Finance group. None for someone who is not finance staff,
// who sees no such group. Asked once per request.
export const listFinanceLinks = cache(async (): Promise<FinanceLink[]> => {
  const { database, actor } = await myContext()

  return (await isFinance(database, actor))
    ? [
        { href: VOUCHERS_PATH, label: "Vouchers" },
        { href: PAYMENTS_PATH, label: "Payments" },
      ]
    : []
})

// The active vouchers of a group the signed-in person is a contact of.
export const listMyVouchersOf = async (groupId: string) =>
  orNotFound(
    listContactVouchers({ ctx: await myContext(), input: { groupId } })
  )
