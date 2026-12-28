"use server"

import { z } from "zod"

import {
  practiceRefundResults,
  type PracticeRefundResult,
} from "@/lib/closing-payment"
import { paymentPath } from "@/lib/finance-payments"
import type { PaidBackFields, RefundFields } from "@/lib/refunds"
import { runChange, type SaveResult } from "@/lib/run-change"
import {
  refundCharge,
  refundFee,
  retryRefund,
} from "@/server/refunds/make-refund"
import { markPaidBack } from "@/server/refunds/mark-paid-back"
import { practiseRefund } from "@/server/refunds/practise-refund"
import { refundPlan } from "@/server/refunds/refund-plan"
import { takeVoucherBack } from "@/server/refunds/take-voucher-back"

// Each checks on the server that the person is finance staff and not on the project.
// None takes an amount: the server works it out.

export async function refundChargeAction(
  chargeId: string,
  input: RefundFields
): Promise<SaveResult> {
  return runChange((ctx) =>
    refundCharge({ ctx, input: { ...input, chargeId } })
  )
}

export async function refundFeeAction(
  paymentId: string,
  input: RefundFields
): Promise<SaveResult> {
  return runChange((ctx) => refundFee({ ctx, input: { ...input, paymentId } }))
}

export async function refundPlanAction(
  paymentId: string,
  input: RefundFields
): Promise<SaveResult> {
  return runChange((ctx) => refundPlan({ ctx, input: { ...input, paymentId } }))
}

export async function takeVoucherBackAction(
  paymentId: string,
  input: RefundFields
): Promise<SaveResult> {
  return runChange((ctx) =>
    takeVoucherBack({ ctx, input: { ...input, paymentId } })
  )
}

export async function retryRefundAction(refundId: string): Promise<SaveResult> {
  return runChange((ctx) => retryRefund({ ctx, input: { refundId } }))
}

export async function markPaidBackAction(
  refundId: string,
  input: PaidBackFields
): Promise<SaveResult> {
  return runChange((ctx) =>
    markPaidBack({ ctx, input: { ...input, refundId } })
  )
}

const practiceResult = z.enum(practiceRefundResults)

// The buttons of the practice page of a refund.
export async function practiseRefundAction(
  reference: string,
  result: PracticeRefundResult
): Promise<SaveResult> {
  return runChange(async (ctx) => {
    const { ownerId } = await practiseRefund({
      ctx,
      input: { reference, result: practiceResult.parse(result) },
    })

    return { path: paymentPath(ownerId) }
  })
}
