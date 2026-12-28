import { createHmac, timingSafeEqual } from "node:crypto"
import { z } from "zod"

import type { Database } from "@/db"
import { recordCharge } from "@/server/closing-fee/record-charge"
import { recordRefundsOf } from "@/server/refunds/record-refund"

import type { PaymentMode } from "./payment-mode"
import { providerOf, type PaymentProvider } from "./provider"

const SIGNATURE = /^[0-9a-f]{128}$/

const eventSchema = z.union([
  z.object({
    event: z.literal("charge.success"),
    data: z.object({ reference: z.string() }),
  }),
  z.object({
    event: z.enum(["refund.processed", "refund.failed"]),
    // The reference of the charge the money came with.
    data: z.object({ transaction_reference: z.string() }),
  }),
])

const answer = (status: number) => new Response(null, { status })

const isSigned = (body: Buffer, signature: string, key: string) =>
  timingSafeEqual(
    createHmac("sha512", key).update(body).digest(),
    Buffer.from(signature, "hex")
  )

function eventIn(body: Buffer) {
  try {
    return eventSchema.safeParse(JSON.parse(body.toString("utf8"))).data
  } catch {
    return undefined
  }
}

// Answers a message of Paystack about a payment. It only says which reference to ask
// about: what was paid comes from Paystack's own answer (recordCharge). Neither the
// message nor the key is ever logged.
export async function answerPaymentMessage(
  request: Request,
  {
    mode,
    database,
    provider = providerOf(mode),
  }: {
    mode: PaymentMode
    database: () => Database
    provider?: PaymentProvider
  }
): Promise<Response> {
  const signature = request.headers.get("x-paystack-signature")

  if (
    mode.kind !== "paystack" ||
    !provider ||
    !signature ||
    !SIGNATURE.test(signature)
  ) {
    return answer(401)
  }

  const body = Buffer.from(await request.arrayBuffer())

  if (!isSigned(body, signature, mode.key)) {
    return answer(401)
  }

  const event = eventIn(body)

  if (!event) {
    return answer(200)
  }

  try {
    if (event.event === "charge.success") {
      await recordCharge(
        { database: database(), provider },
        event.data.reference
      )
    } else {
      await recordRefundsOf(
        { database: database(), provider },
        event.data.transaction_reference
      )
    }

    return answer(200)
  } catch (error) {
    console.error(
      `A payment message was not recorded: ${error instanceof Error ? error.name : "unknown error"}`
    )

    // So Paystack sends it again.
    return answer(500)
  }
}
