import { sql, type SQL } from "drizzle-orm"
import type { AnyPgColumn } from "drizzle-orm/pg-core"

// `inboxOf` as the database works it out, for a column of addresses.
export function inboxIn(column: AnyPgColumn): SQL {
  return sql`regexp_replace(lower(${column}), '^([^+@]+)[+][^@]*@', '\\1@')`
}
