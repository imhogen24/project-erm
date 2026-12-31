import { PAYMENTS_PATH } from "@/lib/finance-payments"
import type { FinanceLink } from "@/lib/menu-links"
import { VOUCHERS_PATH } from "@/lib/vouchers"

// The pages of IMHOGEN's finance staff.
export const FINANCE_LINKS: FinanceLink[] = [
  { href: VOUCHERS_PATH, label: "Vouchers" },
  { href: PAYMENTS_PATH, label: "Payments" },
]
