import { z } from "zod"

import { paymentMethods, type PaymentMethod } from "@/db/closing-lists"
import type { JsonObject } from "@/db/schema"

import type { Found, PageAsked, PaymentProvider } from "./provider"
import { PaymentProviderError } from "./provider-error"

// Paystack's API as its own specification has it
// (https://github.com/PaystackOSS/openapi): "Initialize a transaction" and "Verify a
// transaction". Amounts are in the smallest unit of the currency.
const API = "https://api.paystack.co"

const TIME_LIMIT_MS = 10_000

const LONGEST_CODE = 100

const refusalSchema = z.object({ code: z.string().optional() })

const openedSchema = z.object({
  data: z.object({ authorization_url: z.url({ protocol: /^https$/ }) }),
})

const foundSchema = z.object({
  data: z.object({
    status: z.string(),
    reference: z.string(),
    amount: z.int().nonnegative(),
    currency: z.string(),
    channel: z.string().nullish(),
    paid_at: z.string().nullish(),
    gateway_response: z.string().nullish(),
  }),
})

const NOT_FOUND = "transaction_not_found"

const methodOf = (channel: string | null | undefined): PaymentMethod | null =>
  paymentMethods.find((method) => method === channel) ?? null

// What Paystack answered, or undefined when it is not what its specification says.
function readAs<Schema extends z.ZodType>(
  schema: Schema,
  text: string
): z.output<Schema> | undefined {
  try {
    return schema.safeParse(JSON.parse(text)).data
  } catch {
    return undefined
  }
}

function dayPaid(paidAt: string | null | undefined): Date {
  const date = new Date(paidAt ?? Number.NaN)

  return Number.isNaN(date.getTime()) ? new Date() : date
}

function readFound(text: string, reference: string): Found {
  const read = readAs(foundSchema, text)

  if (!read || read.data.reference !== reference) {
    throw new PaymentProviderError("unreadable_answer")
  }

  const { status, amount, currency, channel, paid_at, gateway_response } =
    read.data

  switch (status) {
    case "success":
      return {
        state: "paid",
        amount,
        currency,
        method: methodOf(channel),
        paidAt: dayPaid(paid_at),
      }
    case "failed":
    case "reversed":
      return {
        state: "failed",
        errorCode: (gateway_response || status).slice(0, LONGEST_CODE),
      }
    case "abandoned":
      return { state: "left" }
    // "ongoing", "pending", "processing", "queued" and whatever else is under way.
    default:
      return { state: "waiting" }
  }
}

export function createPaystack({
  key,
  fetch: send = fetch,
}: {
  key: string
  fetch?: typeof fetch
}): PaymentProvider {
  async function ask(path: string, body?: JsonObject) {
    try {
      const response = await send(`${API}${path}`, {
        method: body ? "POST" : "GET",
        headers: {
          Authorization: `Bearer ${key}`,
          ...(body && { "Content-Type": "application/json" }),
        },
        ...(body && { body: JSON.stringify(body) }),
        cache: "no-store",
        signal: AbortSignal.timeout(TIME_LIMIT_MS),
      })

      return {
        isFine: response.ok,
        status: response.status,
        text: await response.text(),
      }
    } catch (error) {
      // The error may quote what was sent.
      throw new PaymentProviderError(
        error instanceof Error && error.name === "TimeoutError"
          ? "timeout"
          : "no_connection"
      )
    }
  }

  const refusedWith = ({ status, text }: { status: number; text: string }) =>
    (readAs(refusalSchema, text)?.code || `http_${status}`).slice(
      0,
      LONGEST_CODE
    )

  return {
    async openPage({
      email,
      amount,
      currency,
      reference,
      returnTo,
    }: PageAsked) {
      const answer = await ask("/transaction/initialize", {
        email,
        amount,
        currency,
        reference,
        channels: ["mobile_money", "card"],
        callback_url: returnTo,
        // Where its Cancel leads.
        metadata: { cancel_action: returnTo },
      })

      if (!answer.isFine) {
        throw new PaymentProviderError(refusedWith(answer))
      }

      const opened = readAs(openedSchema, answer.text)

      if (!opened) {
        throw new PaymentProviderError("unreadable_answer")
      }

      return { url: opened.data.authorization_url }
    },

    async lookUp(reference) {
      const answer = await ask(
        `/transaction/verify/${encodeURIComponent(reference)}`
      )

      if (!answer.isFine) {
        const code = refusedWith(answer)

        // Its page never opened, so nobody can have paid on it.
        if (answer.status === 404 || code === NOT_FOUND) {
          return { state: "left" }
        }

        throw new PaymentProviderError(code)
      }

      return readFound(answer.text, reference)
    },
  }
}
