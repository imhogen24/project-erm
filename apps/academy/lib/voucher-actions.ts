"use server"

import { runChange, type SaveResult } from "@/lib/run-change"
import type {
  ChangeLastDayFields,
  StopVoucherFields,
  VoucherFields,
} from "@/lib/voucher-fields"
import { voucherPath } from "@/lib/vouchers"
import {
  changeLastDay,
  createVoucher,
  stopVoucher,
} from "@/server/vouchers/save-voucher"

// Each change checks on the server that the person is finance staff.

export async function createVoucherAction(
  dialogId: string,
  input: VoucherFields
): Promise<SaveResult> {
  return runChange(async (ctx) => {
    const { id } = await createVoucher({ ctx, input: { ...input, dialogId } })

    return { path: voucherPath(id) }
  })
}

export async function changeLastDayAction(
  voucherId: string,
  input: ChangeLastDayFields
): Promise<SaveResult> {
  return runChange((ctx) =>
    changeLastDay({ ctx, input: { ...input, voucherId } })
  )
}

export async function stopVoucherAction(
  voucherId: string,
  input: StopVoucherFields
): Promise<SaveResult> {
  return runChange((ctx) =>
    stopVoucher({ ctx, input: { ...input, voucherId } })
  )
}
