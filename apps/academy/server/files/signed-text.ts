import { createHmac, timingSafeEqual } from "node:crypto"

import type { JsonObject } from "@imhogen/engine/db/schema"
import { z } from "zod"

import { env } from "@/env"

// What a signed text is for. The word is part of what is signed, so a text made for one
// purpose never passes for another, nor for anything else signed with the same secret.
type Purpose =
  "academy-upload-ticket" | "academy-disk-upload" | "academy-disk-open"

const signatureOf = (purpose: Purpose, content: string) =>
  createHmac("sha256", env.BETTER_AUTH_SECRET)
    .update(`${purpose}.${content}`)
    .digest()

// A text that holds a value until its end time. Anyone can read it, and only the app
// can make it.
export function signText(
  purpose: Purpose,
  value: JsonObject,
  ends: Date
): string {
  const content = Buffer.from(
    JSON.stringify({ value, ends: ends.getTime() })
  ).toString("base64url")

  return `${content}.${signatureOf(purpose, content).toString("base64url")}`
}

const signed = z.object({ value: z.unknown(), ends: z.number() })

// The value of a signed text, or undefined when it was changed, made for something else
// or is too old.
export function readSigned<Value>(
  purpose: Purpose,
  text: string,
  schema: z.ZodType<Value>,
  now: Date
): Value | undefined {
  const [content = "", signature = "", ...more] = text.split(".")
  const given = Buffer.from(signature, "base64url")
  const right = signatureOf(purpose, content)

  if (
    more.length > 0 ||
    given.length !== right.length ||
    !timingSafeEqual(given, right)
  ) {
    return undefined
  }

  const { value, ends } = signed.parse(
    JSON.parse(Buffer.from(content, "base64url").toString())
  )

  return now.getTime() <= ends ? schema.parse(value) : undefined
}

export const minutesAfter = (now: Date, minutes: number) =>
  new Date(now.getTime() + minutes * 60_000)
