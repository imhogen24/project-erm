import { afterEach, describe, expect, it, vi } from "vitest"

import { paymentModeOf } from "./payment-mode"

const TEST_KEY = "sk_test_a1B2c3"

const LIVE_KEY = "sk_live_a1B2c3"

afterEach(() => {
  vi.unstubAllEnvs()
  vi.restoreAllMocks()
})

describe("whether payments can be taken, and with what", () => {
  it.each([
    [
      "the live app without a key",
      "production",
      "production",
      undefined,
      { kind: "off" },
    ],
    [
      "the live app without a key, whatever NODE_ENV is",
      "production",
      "development",
      undefined,
      { kind: "off" },
    ],
    [
      "the live app with a test key",
      "production",
      "production",
      TEST_KEY,
      { kind: "off", problem: "test_key" },
    ],
    [
      "the live app with a live key",
      "production",
      "production",
      LIVE_KEY,
      { kind: "paystack", key: LIVE_KEY },
    ],
    [
      "a preview with a live key",
      "preview",
      "production",
      LIVE_KEY,
      { kind: "off", problem: "live_key" },
    ],
    [
      "a developer's computer with a live key",
      undefined,
      "development",
      LIVE_KEY,
      { kind: "off", problem: "live_key" },
    ],
    [
      "a preview with a test key",
      "preview",
      "production",
      TEST_KEY,
      { kind: "paystack", key: TEST_KEY },
    ],
    [
      "a developer's computer with a test key",
      undefined,
      "development",
      TEST_KEY,
      { kind: "paystack", key: TEST_KEY },
    ],
    [
      "a developer's computer without a key",
      undefined,
      "development",
      undefined,
      { kind: "practice" },
    ],
    ["tests without a key", undefined, "test", undefined, { kind: "practice" }],
    [
      "a preview without a key",
      "preview",
      "production",
      undefined,
      { kind: "off" },
    ],
    [
      "a built app elsewhere without a key",
      undefined,
      "production",
      undefined,
      { kind: "off" },
    ],
    [
      "the live app with a public key",
      "production",
      "production",
      "pk_live_a1B2c3",
      { kind: "off", problem: "unknown_key" },
    ],
    [
      "a developer's computer with something else",
      undefined,
      "development",
      "secret",
      { kind: "off", problem: "unknown_key" },
    ],
    [
      "the live app with a key and a line break",
      "production",
      "production",
      `${LIVE_KEY}\n`,
      { kind: "off", problem: "unknown_key" },
    ],
  ] as const)("%s", (_name, vercelEnv, nodeEnv, key, expected) => {
    expect(paymentModeOf({ vercelEnv, nodeEnv, key })).toEqual(expected)
  })
})

describe("a wrong key", () => {
  it.each([
    ["production", TEST_KEY],
    ["preview", LIVE_KEY],
    ["production", "pk_live_quoted"],
  ])(
    "on %s is reported once, never quoted, and stops nothing",
    async (vercelEnv, key) => {
      vi.resetModules()
      vi.stubEnv("VERCEL_ENV", vercelEnv)
      vi.stubEnv("PAYSTACK_SECRET_KEY", key)

      const report = vi.spyOn(console, "error").mockImplementation(() => {})
      const { canTakePayments } = await import("./payment-mode")

      expect(canTakePayments()).toBe(false)
      expect(canTakePayments()).toBe(false)
      expect(report).toHaveBeenCalledTimes(1)
      expect(JSON.stringify(report.mock.calls)).not.toContain(key)
    }
  )
})
