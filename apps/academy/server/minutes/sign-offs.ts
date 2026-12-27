import type { JsonObject } from "@imhogen/engine/db/schema"
import { isEngineError } from "@imhogen/engine/errors"
import {
  ValidationError,
  type FieldError,
} from "@imhogen/engine/records/validate"

import { signOffs, type SetSignOff, type SignOff } from "@/db/minutes-lists"
import { tableOf } from "@/lib/gate"
import { tablesWith, type MinutesForm } from "@/lib/minutes/form"
import { textIn } from "@/lib/minutes/rows"
import {
  isAsSigned,
  PENDING,
  SIGN_OFF,
  SIGNED_TABLE,
  withoutSignOffs,
} from "@/lib/minutes/sign-off"
import { assertSupervises } from "@/server/phases/supervises"
import type { InProject } from "@/server/projects/with-project"

import type { InMinutes } from "./access"

// The supervisor's sign-offs of a defense. Only the project's confirmed supervisor of
// the moment sets one. They are kept in a column of their own, never in the answers, so
// nobody else's save can carry or change one.

// Whether whoever saves is that supervisor, who stays so until the transaction ends.
export async function supervisesNow(inside: InProject): Promise<boolean> {
  try {
    await assertSupervises(inside)

    return true
  } catch (error) {
    if (isEngineError(error) && error.code === "FORBIDDEN") {
      return false
    }

    throw error
  }
}

export type Signing = {
  supervises: boolean
  // The sign-off each row was sent with, in the order of the rows. Undefined for a row
  // sent without one, which keeps the one it has.
  asked: (SignOff | undefined)[]
  // What was sent, without them.
  values: JsonObject
}

// Undefined for a form nobody signs off.
export async function readSigning(
  inside: InMinutes,
  form: Pick<MinutesForm, "definition">,
  values: JsonObject
): Promise<Signing | undefined> {
  if (tablesWith(form, SIGN_OFF).length === 0) {
    return undefined
  }

  const supervises = await supervisesNow(inside)
  const problems: FieldError[] = []

  const asked = tableOf(values, SIGNED_TABLE).map((row, index) => {
    if (!(SIGN_OFF in row)) {
      return undefined
    }

    const found = signOffs.find((each) => each === row[SIGN_OFF])

    if (!supervises || !found) {
      problems.push({
        field: SIGNED_TABLE,
        row: index,
        column: SIGN_OFF,
        message: supervises
          ? `Must be one of: ${signOffs.join(", ")}`
          : "Only the supervisor can set this.",
      })
    }

    return found
  })

  if (problems.length > 0) {
    throw new ValidationError(problems)
  }

  return { supervises, asked, values: withoutSignOffs(values) }
}

type Kept = Record<string, SetSignOff>

// The sign-offs once the rows are saved. One stays while its row says the same, or while
// the supervisor changes it, and goes with its row.
export function signOffsAfter(
  { supervises, asked }: Signing,
  {
    kept,
    before,
    after,
    by,
    now,
  }: {
    kept: Kept
    // The answers as they were and as they will be, every row with its ID.
    before: JsonObject
    after: JsonObject
    by: string
    now: Date
  }
): Kept {
  const were = tableOf(before, SIGNED_TABLE)

  return Object.fromEntries(
    tableOf(after, SIGNED_TABLE).flatMap(
      (row, index): [string, SetSignOff][] => {
        const id = textIn(row, "id")
        const has = kept[id]
        const wants = asked[index]

        if (wants !== undefined && wants !== (has?.value ?? PENDING)) {
          return [[id, { value: wants, by, at: now.toISOString() }]]
        }

        const was = were.find((each) => each.id === id)

        return has && was && (supervises || isAsSigned(was, row))
          ? [[id, has]]
          : []
      }
    )
  )
}
