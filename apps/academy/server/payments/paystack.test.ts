import { describe, expect, it, vi } from "vitest"

import type { JsonObject } from "@/db/schema"

import { createPaystack } from "./paystack"

const KEY = "sk_test_abc123"

const REFERENCE = "acf-1"

const asked = {
  email: "fee.third@university.example",
  amount: 20_000,
  currency: "GHS",
  reference: REFERENCE,
  returnTo: "https://academy.example/back",
} as const

// Paystack answering `body`, and what it was sent.
function paystackSaying(body: JsonObject[string], status = 200) {
  const send = vi.fn<typeof fetch>(() =>
    Promise.resolve(Response.json(body, { status }))
  )

  return { send, provider: createPaystack({ key: KEY, fetch: send }) }
}

const verified = (data: JsonObject) => ({
  status: true,
  message: "Verification successful",
  data: {
    reference: REFERENCE,
    status: "success",
    amount: 20_000,
    currency: "GHS",
    channel: "mobile_money",
    paid_at: "2027-04-24T09:15:02.000Z",
    gateway_response: "Approved",
    ...data,
  },
})

describe("opening a payment page", () => {
  it("sends the email, the pesewas, GHS, the reference and both ways to pay, and nothing of the project", async () => {
    const { send, provider } = paystackSaying({
      status: true,
      data: { authorization_url: "https://checkout.paystack.com/abc" },
    })

    expect(await provider.openPage(asked)).toEqual({
      url: "https://checkout.paystack.com/abc",
    })

    const [address, request] = send.mock.calls[0]!

    expect(address).toBe("https://api.paystack.co/transaction/initialize")
    expect(request).toMatchObject({
      method: "POST",
      headers: { Authorization: `Bearer ${KEY}` },
    })
    expect(request?.signal).toBeInstanceOf(AbortSignal)
    expect(JSON.parse(String(request?.body))).toEqual({
      email: asked.email,
      amount: 20_000,
      currency: "GHS",
      reference: REFERENCE,
      channels: ["mobile_money", "card"],
      callback_url: asked.returnTo,
      metadata: { cancel_action: asked.returnTo },
    })
  })

  it.each([
    ["a refusal", { status: false, code: "invalid_key" }, 401, "invalid_key"],
    ["a refusal without a code", {}, 500, "http_500"],
    ["an answer without an address", { data: {} }, 200, "unreadable_answer"],
    [
      "an address that is not safe",
      { data: { authorization_url: "http://checkout.example" } },
      200,
      "unreadable_answer",
    ],
  ])("fails on %s", async (_name, body, status, code) => {
    await expect(
      paystackSaying(body, status).provider.openPage(asked)
    ).rejects.toMatchObject({ code })
  })

  it("fails without quoting anything when nobody answers", async () => {
    const provider = createPaystack({
      key: KEY,
      fetch: () => Promise.reject(new Error(`no route for ${KEY}`)),
    })

    const opening = provider.openPage(asked)

    await expect(opening).rejects.toMatchObject({ code: "no_connection" })
    await expect(opening).rejects.not.toThrow(KEY)
  })
})

describe("looking up a reference", () => {
  it("reads what was paid, how and when", async () => {
    const { send, provider } = paystackSaying(verified({}))

    expect(await provider.lookUp(REFERENCE)).toEqual({
      state: "paid",
      amount: 20_000,
      currency: "GHS",
      method: "mobile_money",
      paidAt: new Date("2027-04-24T09:15:02.000Z"),
    })
    expect(send.mock.calls[0]?.[0]).toBe(
      `https://api.paystack.co/transaction/verify/${REFERENCE}`
    )
  })

  it.each([
    ["failed", { state: "failed", errorCode: "Declined" }],
    ["reversed", { state: "failed", errorCode: "Declined" }],
    ["abandoned", { state: "left" }],
    ["pending", { state: "waiting" }],
    ["ongoing", { state: "waiting" }],
    ["something new", { state: "waiting" }],
  ])("that is %s", async (status, expected) => {
    expect(
      await paystackSaying(
        verified({ status, gateway_response: "Declined" })
      ).provider.lookUp(REFERENCE)
    ).toEqual(expected)
  })

  it("that Paystack does not know is one nobody paid", async () => {
    for (const [body, status] of [
      [{ status: false, code: "transaction_not_found" }, 400],
      [{ status: false }, 404],
    ] as const) {
      expect(await paystackSaying(body, status).provider.lookUp("x")).toEqual({
        state: "left",
      })
    }
  })

  it("believes no answer about another reference, and none it cannot read", async () => {
    for (const body of [
      verified({ reference: "acf-2" }),
      verified({ amount: "20000" }),
      "nothing",
    ]) {
      await expect(
        paystackSaying(body).provider.lookUp(REFERENCE)
      ).rejects.toMatchObject({ code: "unreadable_answer" })
    }
  })
})
