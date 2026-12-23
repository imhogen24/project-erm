import { z } from "zod"

import type { JsonObject } from "@/db/schema"
import { serialOf } from "@imhogen/engine/fields/fixed-rows"
import { IN_PROCESS_QC, qcProblems } from "@/lib/in-process-qc"
import {
  INCOMING_INSPECTION,
  inspectionProblems,
} from "@/lib/incoming-inspection"
import { tools } from "@imhogen/engine/tools/registry"

import { unmetSubmitRules } from "@imhogen/engine/records/filled-on-lock"
import { signaturesOf } from "@imhogen/engine/records/signatures"
import {
  validateRecord,
  type FieldError,
} from "@imhogen/engine/records/validate"

const rows = z.array(z.record(z.string(), z.json()).catch({})).catch([])

const text = z.string().catch("")

// The fields only the approver fills (`reviewFields`), such as D4.2's
// conflict check. None for most tools.
export function reviewKeys(toolId: string): string[] {
  return tools.getTool(toolId)?.reviewFields ?? []
}

// Each table whose rows follow another table of this record (`rowsFrom`
// without a tool), as the record holds them now: one row per row of the
// source, keyed in order, such as 3.1, 3.2 for D4.2's 2.1, 2.2, each with
// what is stored under that key.
export function ownRows(toolId: string, payload: JsonObject): JsonObject {
  const fields = tools.getTool(toolId)?.fields ?? []

  return Object.fromEntries(
    fields.flatMap((field) => {
      if (field.type !== "table" || !field.rowsFrom || field.rowsFrom.tool) {
        return []
      }

      const { field: source, keyedBy } = field.rowsFrom

      const numbered = field.columns.find(
        (column) => column.key === keyedBy
      )?.numbered

      const held = new Map(
        rows
          .parse(payload[field.key])
          .map((row) => [text.parse(row[keyedBy]), row] as const)
      )

      const aligned = rows.parse(payload[source]).map((_, index) => {
        const key = serialOf(numbered, index)

        return { ...held.get(key), [keyedBy]: key }
      })

      return [[field.key, aligned]]
    })
  )
}

// What the writer's save keeps of the approver's fields: what is stored, so
// the writer can never change them.
export function keepReviewed(
  toolId: string,
  stored: JsonObject | undefined,
  values: JsonObject
): JsonObject {
  const kept = { ...values }

  for (const key of reviewKeys(toolId)) {
    if (stored?.[key] === undefined) {
      delete kept[key]
    } else {
      kept[key] = stored[key]
    }
  }

  return kept
}

// A record submitted again, on a tool reviewed afresh each round
// (`reviewsAfresh`), such as D11.3, waits for new answers, so the last ones
// are cleared from it.
export function withoutReview(toolId: string, payload: JsonObject): JsonObject {
  if (!tools.getTool(toolId)?.reviewsAfresh) {
    return payload
  }

  const keys = new Set(reviewKeys(toolId))

  return Object.fromEntries(
    Object.entries(payload).filter(([key]) => !keys.has(key))
  )
}

// What the approver's save writes: the stored record with only the
// approver's fields taken from `values`.
export function withReview(
  toolId: string,
  stored: JsonObject,
  values: JsonObject
): JsonObject {
  const next = { ...stored }

  for (const key of reviewKeys(toolId)) {
    if (values[key] === undefined) {
      delete next[key]
    } else {
      next[key] = values[key]
    }
  }

  return next
}

const answered = z.union([
  z.string().trim().min(1),
  z.number(),
  z.boolean(),
  z.array(z.unknown()).min(1),
  z.record(z.string(), z.unknown()),
])

// What a tool's own review rules ask of the approver beyond its fields,
// such as D7.6's inspection of each item received, or D8.5's batch never
// cleared with a point failed. None for most tools.
function toolReviewProblems(toolId: string, payload: JsonObject): FieldError[] {
  switch (toolId) {
    case INCOMING_INSPECTION: {
      return inspectionProblems(payload)
    }

    case IN_PROCESS_QC: {
      return qcProblems({ ...payload, ...ownRows(toolId, payload) })
    }

    default: {
      return []
    }
  }
}

// What stops the approver signing: an approver's field left unanswered, such
// as a 3.0 row of D4.2 with no Yes or No, or a No with no alternative, and
// any `reviewWhen` rule not met, such as 4.0 answered No, or a tool's own
// rule, such as D7.6's rejection without its reason.
export function unmetReview(toolId: string, payload: JsonObject): FieldError[] {
  const keys = reviewKeys(toolId)

  if (keys.length === 0) {
    return []
  }

  const reviewed = {
    ...Object.fromEntries(
      keys.flatMap((key) =>
        payload[key] === undefined ? [] : [[key, payload[key]]]
      )
    ),
    ...Object.fromEntries(
      Object.entries(ownRows(toolId, payload)).filter(([key]) =>
        keys.includes(key)
      )
    ),
  }

  const checked = validateRecord(toolId, reviewed, {
    forSubmit: true,
    review: true,
  })

  const tool = tools.getTool(toolId)
  const rules = tool?.reviewWhen ?? []

  // An approver's answer needed before signing, unless the record holds the
  // option that spares it, such as D7.2's overrun reason within budget.
  const needed = (tool?.reviewNeeds ?? []).flatMap((need) =>
    answered.safeParse(reviewed[need.field]).success ||
    (need.unless && payload[need.unless.field] === need.unless.is)
      ? []
      : [{ field: need.field, message: need.message }]
  )

  const errors = [
    ...(checked.ok ? [] : checked.errors),
    ...needed,
    ...unmetSubmitRules(toolId, { ...payload, ...reviewed }, new Map(), rules),
    ...toolReviewProblems(toolId, payload),
  ]

  // A signature on the record is never one of the approver's answers.
  const signatures = new Set(Object.keys(signaturesOf(toolId, payload)))

  return errors.filter((error) => !signatures.has(error.field))
}
