import { z } from "zod"

import type { JsonObject } from "@/db/schema"
import { releaseToken, verificationCells } from "@/lib/stage-verification"
import type { ShownRecord } from "@/server/records/system-values"

const text = z.string().trim().min(1).optional().catch(undefined)

// What RND.D1.2 shows of its own working out: the count and the release
// line from the gates as they stand, and, once locked, the token it was
// stamped with.
export function verificationValues(record: ShownRecord): JsonObject {
  const payload = record?.payload ?? {}
  const token = text.parse(payload.token)

  return {
    ...verificationCells(payload),
    ...(record?.state === "locked" && token && { token }),
  }
}

// Submitting, which locks RND.D1.2 at once, keeps the count and the release
// line and stamps the token. An approved change reopens a locked record, and
// locking it again keeps the token it already has.
export function verificationOnSubmit(payload: JsonObject, now = new Date()) {
  return {
    values: {
      ...verificationCells(payload),
      token: text.parse(payload.token) ?? releaseToken(now),
    },
    errors: [],
  }
}
