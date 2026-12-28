"use server"

import { z } from "zod"

import type { ChargeState } from "@/db/closing-lists"
import { practiceResults, type PracticeResult } from "@/lib/closing-payment"
import { chargePath } from "@/lib/project-paths"
import { runChange, type SaveResult } from "@/lib/run-change"
import { requireSession } from "@/lib/session"
import { checkCharge } from "@/server/closing-fee/check-charge"
import { payFee } from "@/server/closing-fee/pay-fee"
import { practise } from "@/server/closing-fee/practise"
import { startPayment } from "@/server/closing-fee/start-payment"
import { getDatabase } from "@/server/database"

const practiceResult = z.enum(practiceResults)

// Each action checks on the server what the signed-in person may do. None takes an
// amount: the server works it out.

export async function startPaymentAction(
  projectId: string
): Promise<SaveResult> {
  return runChange((ctx) => startPayment({ ctx, input: { projectId } }))
}

// The path is the address of the payment page, which may be another company's.
export async function payFeeAction(projectId: string): Promise<SaveResult> {
  return runChange(async (ctx) => {
    const { url } = await payFee({ ctx, input: { projectId } })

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
