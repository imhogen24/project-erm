import type { JsonObject } from "@imhogen/engine/db/schema"

import { textIn, typedRows } from "./rows"
import { PENDING, SIGN_OFF, SIGNED_TABLE } from "./sign-off"
import type { Stop } from "./steps"
import { openTasks } from "./sums"

const NAMED = 5

// "ACT-01", "ACT-01 and ACT-02", or five of them "and 3 more".
export function named(ids: readonly string[]) {
  const more = ids.length - NAMED

  return more > 0
    ? `${ids.slice(0, NAMED).join(", ")} and ${more} more`
    : [ids.slice(0, -1).join(", "), ids.at(-1)].filter(Boolean).join(" and ")
}

// What in a review or a defense stops the supervisor from approving its minutes: an open
// task with high priority, and a question without an answer of theirs. A question that
// needs a revision does not: the minutes are right, although the work is not.
export function whyNotReady(values: JsonObject): Stop | undefined {
  const high = openTasks(values)
    .filter(({ row }) => row.priority === "High")
    .map(({ row }) => textIn(row, "id"))

  if (high.length > 0) {
    return {
      code: "INVALID_STATE",
      message: `${named(high)} ${high.length === 1 ? "has high priority and is" : "have high priority and are"} still open.`,
    }
  }

  const pending = typedRows(values, SIGNED_TABLE)
    .filter(({ row }) => (textIn(row, SIGN_OFF) || PENDING) === PENDING)
    .map(({ row }) => textIn(row, "id"))

  return pending.length === 0
    ? undefined
    : { code: "INVALID_STATE", message: `Answer ${named(pending)} first.` }
}
