import { createHash } from "node:crypto"

import type { JsonObject, JsonValue } from "@imhogen/engine/db/schema"

// JSON with the keys of every object sorted by their character codes and no spaces.
// Written by hand, as JSON.stringify puts keys such as "10" first, whatever the order.
export function sortedJson(value: JsonValue): string {
  if (Array.isArray(value)) {
    return `[${value.map(sortedJson).join(",")}]`
  }

  if (value instanceof Object) {
    const pairs = Object.keys(value)
      // With no function of its own, a sort is by character codes.
      .toSorted()
      .map((key) => `${JSON.stringify(key)}:${sortedJson(value[key]!)}`)

    return `{${pairs.join(",")}}`
  }

  return JSON.stringify(value)
}

// The fingerprint of a screen's answers: the same for the same answers, whenever the
// file was made. It is no proof of who made it.
export const payloadHash = (payload: JsonObject): string =>
  createHash("sha256").update(sortedJson(payload), "utf8").digest("hex")
