import { createHmac } from "node:crypto"
import { afterAll, afterEach, describe, expect, it, vi } from "vitest"

import { createClosingFeeWorld } from "@/server/closing-fee/testing"

import type { PaymentMode } from "./payment-mode"
import { answerPaymentMessage } from "./webhook"

vi.setConfig({ testTimeout: 60_000, hookTimeout: 60_000 })

const KEY = "sk_live_abc123"

const world = createClosingFeeWorld()

const { database } = world

afterEach(() => {
  vi.restoreAllMocks()
})

afterAll(async () => {
  await database.pool.end()
})

const signed = (body: string, key = KEY) =>
  createHmac("sha512", key).update(body).digest("hex")

const success = (reference: string) =>
  JSON.stringify({ event: "charge.success", data: { reference } })

function send(
  body: string,
  signature?: string,
  mode: PaymentMode = { kind: "paystack", key: KEY },
  provider = world.provider()
) {
  const request = new Request("https://academy.example/api/webhooks/payments", {
    method: "POST",
    body,
    ...(signature !== undefined && {
      headers: { "x-paystack-signature": signature },
    }),
  })

  return answerPaymentMessage(request, {
    mode,
    provider,
    database: () => database,
  }).then(({ status }) => status)
}

async function paidPage() {
  const team = await world.begun()
  const reference = await world.open(team, team.esi)

  world.provider().pay(reference)

  return { team, reference }
}

describe("a message of Paystack", () => {
  it("records the charge once, however often it comes", async () => {
    const { reference } = await paidPage()
    const body = success(reference)

    expect(await send(body, signed(body))).toBe(200)
    expect(await send(body, signed(body))).toBe(200)
    expect(await world.chargeOf(reference)).toMatchObject({
      state: "paid",
      counted: 20_000,
    })
  })

  it("without a right signature is refused, and nothing is asked or saved", async () => {
    const { reference } = await paidPage()
    const body = success(reference)

    for (const signature of [
      undefined,
      "",
      "short",
      "z".repeat(128),
      signed(body, "sk_live_other"),
      signed(`${body} `),
      `${signed(body)}00`,
    ]) {
      expect(await send(body, signature)).toBe(401)
    }

    expect(world.provider().lookedUp).toHaveLength(0)
    expect((await world.chargeOf(reference)).state).toBe("open")
  })

  it("is refused while the app has no right key", async () => {
    const { reference } = await paidPage()
    const body = success(reference)

    for (const mode of [
      { kind: "off" },
      { kind: "off", problem: "test_key" },
      { kind: "practice" },
    ] as const) {
      expect(await send(body, signed(body), mode)).toBe(401)
    }

    expect((await world.chargeOf(reference)).state).toBe("open")
  })

  it("is believed in nothing but the reference", async () => {
    const team = await world.begun()
    const reference = await world.open(team, team.esi)

    const body = JSON.stringify({
      event: "charge.success",
      data: { reference, status: "success", amount: 20_000, currency: "GHS" },
    })

    expect(await send(body, signed(body))).toBe(200)
    expect((await world.chargeOf(reference)).state).toBe("open")
  })

  it("of another kind, about an unknown reference or not readable is ignored", async () => {
    const { reference } = await paidPage()

    for (const body of [
      success("acf-unknown"),
      JSON.stringify({ event: "transfer.success", data: { reference } }),
      "not json",
    ]) {
      expect(await send(body, signed(body))).toBe(200)
    }

    expect((await world.chargeOf(reference)).state).toBe("open")
  })

  it("that cannot be recorded is answered with 500, and logs neither the message nor the key", async () => {
    const report = vi.spyOn(console, "error").mockImplementation(() => {})
    const { reference } = await paidPage()
    const body = success(reference)

    world.provider().setDown(true)
    expect(await send(body, signed(body))).toBe(500)
    expect(JSON.stringify(report.mock.calls)).not.toContain(reference)
    expect(JSON.stringify(report.mock.calls)).not.toContain(KEY)

    world.provider().setDown(false)
    expect(await send(body, signed(body))).toBe(200)
    expect((await world.chargeOf(reference)).state).toBe("paid")
  })
})
