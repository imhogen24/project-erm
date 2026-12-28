import { z } from "zod"

import type { JsonObject } from "../db/schema"
import type { Transaction } from "../audit/audit"
import { withoutUnneededCells } from "../fields/unneeded-rows"
import { tools } from "../tools/registry"
import { withoutInherited } from "./inherited"
import { unmetSubmitRules } from "./filled-on-lock"
import { rowsNotNeeded } from "./not-needed"
import { unmetOptionsFrom } from "./options-from"
import { signOffsDue, withoutSignatures } from "./signatures"
import {
  ValidationError,
  validateAgainst,
  validateRecord,
  type FieldError,
} from "./validate"
import { recordHooks } from "./hooks"
import { toolOnProject } from "./unneeded-rows"
import type { ToolRecord } from "./record"

const rowObject = z.record(z.string(), z.json())

// What the system wrote, such as an invite's time, a table the system keeps
// or a row's worked-out total, is not the writer's to answer, so submitting
// does not check it.
function withoutSystemValues(toolId: string, payload: JsonObject): JsonObject {
  const fields = tools.getTool(toolId)?.fields ?? []

  return Object.fromEntries(
    Object.entries(payload).flatMap(([key, value]) => {
      const field = fields.find((each) => each.key === key)

      if (field?.systemFilled || (field?.type === "table" && field.readOnly)) {
        return []
      }

      if (field?.type !== "table" || !Array.isArray(value)) {
        return [[key, value]]
      }

      const system = field.columns
        .filter((column) => column.systemFilled)
        .map((column) => column.key)

      if (system.length === 0) {
        return [[key, value]]
      }

      return [
        [
          key,
          value.map((row) => {
            const cells = rowObject.safeParse(row)

            return cells.success
              ? Object.fromEntries(
                  Object.entries(cells.data).filter(
                    ([column]) => !system.includes(column)
                  )
                )
              : row
          }),
        ],
      ]
    })
  )
}

// What submitting a draft checks, which refuses it with every field error:
// the answers complete, the tool's submit rules, and picks and kept rows
// still holding. Also used before a send that locks without a submit, such
// as D6.1's.
export async function submitChecks(
  transaction: Transaction,
  saved: ToolRecord,
  problems?: FieldError[]
) {
  const answers =
    (await recordHooks().answersToSubmit?.(transaction, saved)) ?? saved.payload

  const tool = await toolOnProject(transaction, saved)

  const current = {
    ...saved,
    payload: tool ? withoutUnneededCells(tool, answers) : answers,
  }

  const written = withoutInherited(current.toolId, current.payload)

  const typed = withoutSystemValues(
    current.toolId,
    withoutSignatures(current.toolId, written)
  )

  const checked = tool
    ? validateAgainst(tool, typed, { forSubmit: true })
    : validateRecord(current.toolId, typed, { forSubmit: true })

  if (!checked.ok) {
    throw new ValidationError(checked.errors)
  }

  // What submitting works out, such as D3.7's variance, is what the
  // submit rules read beside the answers.
  const worked = (await recordHooks().submittedValues?.(
    transaction,
    current
  )) ?? {
    values: {},
    errors: [],
  }

  const unmet = [
    ...(tools.getTool(current.toolId)?.submitNeeds ?? []).filter(
      (need) =>
        !current.payload[need.field] &&
        !(need.unless && current.payload[need.unless.field] === need.unless.is)
    ),
    ...unmetSubmitRules(
      current.toolId,
      { ...current.payload, ...worked.values },
      await rowsNotNeeded(transaction, current.projectId, current.toolId)
    ),
    // Each row's sign-off due on the draft, such as D8.1's tasks marked Done.
    ...signOffsDue(current.toolId, current.payload).map((cell) => ({
      ...cell,
      message: "Must be signed",
    })),
  ]

  if (unmet.length > 0) {
    throw new ValidationError(unmet)
  }

  // A pick from another tool's table must still be one of its rows, and
  // not one another record already holds. A row the table started on
  // from another tool stays, with its locked cells as the app set them.
  const errors = [
    ...worked.errors,
    ...(await unmetOptionsFrom(transaction, current)),
    ...(problems ??
      (await recordHooks().submitProblems?.(transaction, current)) ??
      []),
  ]

  if (errors.length > 0) {
    throw new ValidationError(errors)
  }

  return { written, worked }
}

// Refuses a draft that submitting would refuse, with the same errors. `problems` are what
// the hook submitProblems would find, for an app that has worked them out already.
export async function assertSubmittable(
  transaction: Transaction,
  current: ToolRecord,
  problems?: FieldError[]
): Promise<void> {
  await submitChecks(transaction, current, problems)
}
