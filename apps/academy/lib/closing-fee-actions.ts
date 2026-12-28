"use server"

import { z } from "zod"

import type { ChargeState } from "@/db/closing-lists"
import {
  payWhats,
  type ClosingChoice,
  type PayWhat,
} from "@/lib/closing-choice"
import { practiceResults, type PracticeResult } from "@/lib/closing-payment"
import { chargePath } from "@/lib/project-paths"
import { runChange, type SaveResult } from "@/lib/run-change"
import type { VoucherCodeFields } from "@/lib/voucher-fields"
import { requireSession } from "@/lib/session"
import { changePayment } from "@/server/closing-fee/change-payment"
import { checkCharge } from "@/server/closing-fee/check-charge"
import { payFee } from "@/server/closing-fee/pay-fee"
import { practise } from "@/server/closing-fee/practise"
import { startPayment } from "@/server/closing-fee/start-payment"
import { takePaidDesign } from "@/server/closing-fee/take-paid-design"
import { applyVoucher } from "@/server/vouchers/apply-voucher"
import { getDatabase } from "@/server/database"

const practiceResult = z.enum(practiceResults)

const payWhat = z.enum(payWhats)

const shownAmount = z.string().max(40)

// Each action checks on the server what the signed-in person may do. None is told what
// to pay: the server works it out, and only compares what the page showed.

export async function startPaymentAction(
  projectId: string,
  choice?: ClosingChoice
): Promise<SaveResult> {
  return runChange((ctx) => startPayment({ ctx, input: { projectId, choice } }))
}

export async function changePaymentAction(
  projectId: string,
  choice: ClosingChoice
): Promise<SaveResult> {
  return runChange((ctx) =>
    changePayment({ ctx, input: { projectId, choice } })
  )
}

export async function takePaidDesignAction(
  projectId: string
): Promise<SaveResult> {
  return runChange((ctx) => takePaidDesign({ ctx, input: { projectId } }))
}

export async function applyVoucherAction(
  projectId: string,
  input: VoucherCodeFields
): Promise<SaveResult> {
  return runChange((ctx) =>
    applyVoucher({ ctx, input: { ...input, projectId } })
  )
}

// The path is the address of the payment page, which may be another company's.
export async function payFeeAction(
  projectId: string,
  what: PayWhat,
  shown: string
): Promise<SaveResult> {
  return runChange(async (ctx) => {
    const { url } = await payFee({
      ctx,
      input: {
        projectId,
        what: payWhat.parse(what),
        shown: shownAmount.parse(shown),
      },
    })

    return { path: url }
  })
}

// Asked again and again by a page that waits for a payment.
export async function checkChargeAction(
  projectId: string,
  reference: string
): Promise<ChargeState> {
  const session = await requireSession()

  return checkCharge({
    ctx: { database: getDatabase(), actor: session.user.id },
    input: { projectId, reference },
  })
}

// The three buttons of the practice page.
export async function practiseAction(
  reference: string,
  result: PracticeResult
): Promise<SaveResult> {
  return runChange(async (ctx) => {
    const { projectId } = await practise({
      ctx,
      input: { reference, result: practiceResult.parse(result) },
    })

    return { path: chargePath(projectId, reference) }
  })
}
