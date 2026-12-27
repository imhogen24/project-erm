import type { JsonObject } from "@imhogen/engine/db/schema"

import type { SignOff } from "@/db/minutes-lists"
import { tableOf } from "@/lib/gate"

import { textIn } from "./rows"

export { signOffs } from "@/db/minutes-lists"

// The supervisor's sign-off of each question of a defense. It is kept apart from the
// answers, by the row's ID (server/minutes/sign-offs.ts), and shown as the row's last
// cell. It counts towards the approval of the phase only while the workspace requires
// finished review minutes (review-minutes.ts).

export const PENDING = "Pending" satisfies SignOff

export const SIGNED_TABLE = "questions"

export const SIGN_OFF = "signOff"

const signedCells = ["chapter", "question", "response", "revision"] as const

// Whether a row still says what it said. If someone other than the supervisor changes
// it, its sign-off goes back to Pending.
export const isAsSigned = (was: JsonObject, now: JsonObject) =>
  signedCells.every((cell) => textIn(was, cell) === textIn(now, cell))

const rowOf = (rows: readonly JsonObject[], id: string) =>
  id === "" ? undefined : rows.find((row) => textIn(row, "id") === id)

// The sign-off a row has for someone who cannot set it, given the rows as they were
// saved.
export function heldSignOff(saved: readonly JsonObject[], row: JsonObject) {
  const was = rowOf(saved, textIn(row, "id"))

  return (was && isAsSigned(was, row) && textIn(was, SIGN_OFF)) || PENDING
}

// The values with those sign-offs in their rows.
export const withHeldSignOffs = (
  saved: readonly JsonObject[],
  values: JsonObject
): JsonObject =>
  values[SIGNED_TABLE] === undefined
    ? values
    : {
        ...values,
        [SIGNED_TABLE]: tableOf(values, SIGNED_TABLE).map((row) => ({
          ...row,
          [SIGN_OFF]: heldSignOff(saved, row),
        })),
      }

// The rows as they are once such a save is through, with the IDs it gave.
export const savedRows = (
  saved: readonly JsonObject[],
  sent: JsonObject,
  ids: readonly string[] = []
): JsonObject[] =>
  tableOf(sent, SIGNED_TABLE).map((row, index) => ({
    ...row,
    id: ids[index] ?? textIn(row, "id"),
    [SIGN_OFF]: heldSignOff(saved, row),
  }))

// The values without any sign-off, as everyone but the supervisor sends them.
export const withoutSignOffs = (values: JsonObject): JsonObject =>
  values[SIGNED_TABLE] === undefined
    ? values
    : {
        ...values,
        [SIGNED_TABLE]: tableOf(values, SIGNED_TABLE).map((row) =>
          Object.fromEntries(
            Object.entries(row).filter(([key]) => key !== SIGN_OFF)
          )
        ),
      }
