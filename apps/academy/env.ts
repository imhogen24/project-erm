import { z } from "zod"

// process.env holds strings, and an empty one counts as not set.
const raw = z
  .string()
  .optional()
  .transform((value) => value || undefined)

const set = <T extends z.ZodType<unknown, string>>(schema: T) =>
  raw.pipe(z.string()).pipe(schema)

const optional = <T extends z.ZodType<unknown, string>>(schema: T) =>
  raw.pipe(schema.optional())

// Every environment variable Academy reads: the database, sign-in, email, the
// scheduled jobs and file uploads. The server checks them all once when it starts
// (instrumentation.ts), so a missing or malformed value is reported there, by
// name. Only what the app cannot run without is required: the rest are checked
// when they are set, and the code that uses them says what happens without
// them.
const schema = z.object({
  NODE_ENV: optional(z.enum(["development", "test", "production"])),
  VERCEL_ENV: optional(z.string()),
  DATABASE_URL: set(z.url({ protocol: /^postgres(ql)?$/ })),
  BETTER_AUTH_SECRET: set(z.string()),
  BETTER_AUTH_URL: set(z.url({ protocol: /^https?$/ })),
  EMAIL_FROM: optional(z.string()),
  RESEND_API_KEY: optional(z.string()),
  INNGEST_DEV: optional(z.string()),
  INNGEST_SIGNING_KEY: optional(z.string()),
  INNGEST_EVENT_KEY: optional(z.string()),
  // Cloudflare R2, where files are kept. What works with and without them is in
  // server/files/file-storage.ts. The endpoint is the bucket's S3 address without the
  // bucket's name.
  R2_ENDPOINT: optional(z.string()),
  R2_BUCKET: optional(z.string()),
  R2_ACCESS_KEY_ID: optional(z.string()),
  R2_SECRET_ACCESS_KEY: optional(z.string()),
  // Paystack's secret key. What works with and without it is in
  // server/payments/payment-mode.ts. A wrong one never stops the app from starting.
  PAYSTACK_SECRET_KEY: optional(z.string()),
  // The key of IMHOGEN's Anthropic account. What works with and without it is in
  // server/ai/ai-mode.ts.
  ANTHROPIC_API_KEY: optional(z.string()),
})

type Env = z.output<typeof schema>

type Name = keyof Env

function read<N extends Name>(name: N): Env[N] {
  const result = schema.shape[name].safeParse(process.env[name])

  if (!result.success) {
    throw new Error(
      process.env[name] ? `${name} is not valid` : `${name} is not set`
    )
  }

  // SAFETY: result came from schema.shape[name], whose output is Env[N];
  // TypeScript cannot follow a generic key into the shape.
  return result.data as Env[N]
}

// Code reads variables from here, never from process.env. Each value is read
// when it is used, not copied at start-up, so a test that changes one sees
// the change.
export const env = {
  get NODE_ENV() {
    return read("NODE_ENV")
  },
  get VERCEL_ENV() {
    return read("VERCEL_ENV")
  },
  get DATABASE_URL() {
    return read("DATABASE_URL")
  },
  get BETTER_AUTH_SECRET() {
    return read("BETTER_AUTH_SECRET")
  },
  get BETTER_AUTH_URL() {
    return read("BETTER_AUTH_URL")
  },
  get EMAIL_FROM() {
    return read("EMAIL_FROM")
  },
  get RESEND_API_KEY() {
    return read("RESEND_API_KEY")
  },
  get INNGEST_DEV() {
    return read("INNGEST_DEV")
  },
  get INNGEST_SIGNING_KEY() {
    return read("INNGEST_SIGNING_KEY")
  },
  get INNGEST_EVENT_KEY() {
    return read("INNGEST_EVENT_KEY")
  },
  get R2_ENDPOINT() {
    return read("R2_ENDPOINT")
  },
  get R2_BUCKET() {
    return read("R2_BUCKET")
  },
  get R2_ACCESS_KEY_ID() {
    return read("R2_ACCESS_KEY_ID")
  },
  get R2_SECRET_ACCESS_KEY() {
    return read("R2_SECRET_ACCESS_KEY")
  },
  get PAYSTACK_SECRET_KEY() {
    return read("PAYSTACK_SECRET_KEY")
  },
  get ANTHROPIC_API_KEY() {
    return read("ANTHROPIC_API_KEY")
  },
} satisfies Env

// For a value the calling code cannot do without, even where the app can
// start without it (the sender address, before an email is sent).
export function requireEnv(name: Name): string {
  const value = read(name)

  if (!value) {
    throw new Error(`${name} is not set`)
  }

  return value
}

// Run once at start-up. A production build runs without the app's secrets,
// so the check waits for the server that runs it.
export function checkEnv() {
  if (process.env.NEXT_PHASE === "phase-production-build") {
    return
  }

  const result = schema.safeParse(process.env)

  if (!result.success) {
    const names = new Set(result.error.issues.map(({ path }) => path[0]))

    throw new Error(
      `Environment variables missing or not valid: ${[...names].join(", ")}. See apps/academy/env.ts.`
    )
  }
}
