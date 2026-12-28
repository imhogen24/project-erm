// The lists behind department vouchers. Screens and the database read the same
// lists, so this file has no database code.

export const voucherActions = [
  "created",
  "last_day_changed",
  "stopped",
] as const

export type VoucherAction = (typeof voucherActions)[number]
