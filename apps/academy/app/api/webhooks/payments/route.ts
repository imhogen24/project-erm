// Academy's engine setup, before anything that uses the engine.
import "@/lib/tools"
import { getDatabase } from "@/server/database"
import { paymentMode } from "@/server/payments/payment-mode"
import { answerPaymentMessage } from "@/server/payments/webhook"

// Paystack's messages about payments. It needs no session: its signature is checked.
export const POST = (request: Request) =>
  answerPaymentMessage(request, { mode: paymentMode(), database: getDatabase })
