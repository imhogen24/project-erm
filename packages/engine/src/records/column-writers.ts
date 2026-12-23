import { isDeepStrictEqual } from "node:util"

import { z } from "zod"

import type { JsonObject } from "../db/schema"
import { roleAllows } from "../permissions/permissions"
import type { AppRole } from "../register"
import type { ToolDefinition } from "../tools/define-tool"
import { tools } from "../tools/registry"

import { withoutSignatures } from "./signatures"
import { ValidationError } from "./validate"

type ColumnWriters = NonNullable<ToolDefinition["columnWriters"]>

const rowsOf = z.array(z.record(z.string(), z.json()).catch({})).catch([])

// The tool's column writers, when these roles make the person one: they
// hold one of its roles and may not write the tool as a whole, such as
// D6.7's LD, who keeps each ticket's Status.
export function columnsWrittenBy(
  toolId: string,
  held: readonly AppRole[]
): ColumnWriters | undefined {
  const rule = tools.getTool(toolId)?.columnWriters

  if (!rule || roleAllows(held, toolId, "write")) {
    return undefined
  }

  return held.some((role) => rule.roles.includes(role)) &&
    roleAllows(held, toolId, "read")
    ? rule
    : undefined
}

// The stored payload with only the rule's columns taken from what the
// column writer sent, row by row: every other value keeps what was saved.
// Sending a different number of rows is refused, since they add and remove
// none. A change clears the signatures, as any edit of a draft does.
export function withWrittenColumns(
  toolId: string,
  rule: ColumnWriters,
  stored: JsonObject,
  sent: JsonObject
): JsonObject {
  const held = rowsOf.parse(stored[rule.field] ?? [])
  const given = rowsOf.parse(sent[rule.field] ?? [])

  if (given.length !== held.length) {
    throw new ValidationError([
      {
        field: rule.field,
        message: "Only the writers add or remove rows of this table",
      },
    ])
  }

  const rows = held.map((row, index) => {
    const next: JsonObject = { ...row }

    for (const key of rule.columns) {
      const value = given[index]?.[key]

      if (value === undefined || value === null || value === "") {
        delete next[key]
      } else {
        next[key] = value
      }
    }

    return next
  })

  if (isDeepStrictEqual(rows, held)) {
    return stored
  }

  return { ...withoutSignatures(toolId, stored), [rule.field]: rows }
}

// The tool as a column writer's form shows it: their table keeps the
// `rows` it holds, with no Add row or Remove, and every column but theirs
// reads as set, as a kept row's locked cells do. Every other field is held
// back by the form.
export function asColumnWriter(
  tool: ToolDefinition,
  rule: ColumnWriters,
  rows: number
): ToolDefinition {
  return {
    ...tool,
    fields: tool.fields.map((field) => {
      if (field.type !== "table" || field.key !== rule.field) {
        return field
      }

      const locked = field.columns
        .map((column) => column.key)
        .filter((key) => !rule.columns.includes(key))

      return locked.length === 0
        ? field
        : { ...field, keptRows: { locked, only: true, count: rows } }
    }),
  }
}
