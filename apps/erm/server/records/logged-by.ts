import { eq } from "drizzle-orm"
import { z } from "zod"

import { people, type JsonObject } from "@/db/schema"
import { initialsOf } from "@/lib/initials"
import type { Transaction } from "@imhogen/engine/audit"
import { tools } from "@/server/tools/registry"

type Reader = Pick<Transaction, "select">

const rows = z.array(z.record(z.string(), z.json()).catch({})).catch([])

const text = z.string().trim().catch("")

// The values with each row's `loggedBy` cell set, such as D6.5.4's Auditor
// Sign-off: a row sent back with initials the record already holds keeps
// them, so each row stays signed by the person who first logged it; any
// other row, new or sent with initials the record never held, is signed
// with the initials of the person saving.
export async function withLoggedBy(
  database: Reader,
  actor: string,
  toolId: string,
  values: JsonObject,
  stored: JsonObject = {}
): Promise<JsonObject> {
  const tables = (tools.getTool(toolId)?.fields ?? []).flatMap((field) =>
    field.type === "table" &&
    field.columns.some((column) => "loggedBy" in column && column.loggedBy)
      ? [field]
      : []
  )

  if (tables.length === 0) {
    return values
  }

  const [person] = await database
    .select({ name: people.name })
    .from(people)
    .where(eq(people.id, actor))

  const initials = initialsOf(person?.name ?? "")

  const filled: JsonObject = { ...values }

  for (const table of tables) {
    if (values[table.key] === undefined) {
      continue
    }

    const keys = table.columns.flatMap((column) =>
      "loggedBy" in column && column.loggedBy ? [column.key] : []
    )

    const held = new Set(
      rows
        .parse(stored[table.key])
        .flatMap((row) => keys.map((key) => text.parse(row[key])))
        .filter(Boolean)
    )

    filled[table.key] = rows.parse(values[table.key]).map((row) => {
      const next = { ...row }

      for (const key of keys) {
        if (!held.has(text.parse(next[key]))) {
          next[key] = initials
        }
      }

      return next
    })
  }

  return filled
}
