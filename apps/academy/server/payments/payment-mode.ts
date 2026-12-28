import { env } from "@/env"

export type PaymentMode =
  | { kind: "paystack"; key: string }
  // A page of Academy's own that stands in for Paystack's, on a developer's computer
  // and in tests.
  | { kind: "practice" }
  | { kind: "off"; problem?: KeyProblem }

export type KeyProblem = "test_key" | "live_key" | "unknown_key"

// A secret key says in its beginning what it moves: sk_test_ pretend money, sk_live_
// real money.
const KEYS = /^sk_(test|live)_[A-Za-z0-9]+$/

// Whether payments can be taken, and with what. Real money moves only on the live app,
// and pretend money never does anything there. The live app is the one whose VERCEL_ENV
// is production.
export function paymentModeOf({
  vercelEnv,
  nodeEnv,
  key,
}: {
  vercelEnv?: string
  nodeEnv?: string
  key?: string
}): PaymentMode {
  const isLive = vercelEnv === "production"

  if (!key) {
    return !isLive && nodeEnv !== "production"
      ? { kind: "practice" }
      : { kind: "off" }
  }

  const moves = KEYS.exec(key)?.[1]

  if (moves === undefined) {
    return { kind: "off", problem: "unknown_key" }
  }

  if (moves === (isLive ? "live" : "test")) {
    return { kind: "paystack", key }
  }

  return { kind: "off", problem: isLive ? "test_key" : "live_key" }
}

const problems: Record<KeyProblem, string> = {
  test_key: "it is a test key, and this is the live app",
  live_key: "it is a live key, and this is not the live app",
  unknown_key: "it is no secret key of Paystack",
}

// Each once in the life of a server, as every page of a project asks.
const reported = new Set<KeyProblem>()

// The same for this server. A wrong key is reported without quoting it, and never stops
// anything: no team is asked for a fee meanwhile.
export function paymentMode(): PaymentMode {
  const mode = paymentModeOf({
    vercelEnv: env.VERCEL_ENV,
    nodeEnv: env.NODE_ENV,
    key: env.PAYSTACK_SECRET_KEY,
  })

  if (mode.kind === "off" && mode.problem && !reported.has(mode.problem)) {
    reported.add(mode.problem)
    console.error(
      `PAYSTACK_SECRET_KEY is wrong: ${problems[mode.problem]}. No payment is taken.`
    )
  }

  return mode
}

export const canTakePayments = () => paymentMode().kind !== "off"
