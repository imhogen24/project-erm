import { bigint, integer, pgTable, text, uuid } from "drizzle-orm/pg-core"

// How many requests each network address made to signing in and the addresses beside it,
// one row for each of the two together. Better-Auth writes it, and names the columns
// (server/auth/auth.ts). It is in the database because on Vercel the running copies of the
// app do not share their memory.
export const rateLimits = pgTable("rate_limits", {
  id: uuid().primaryKey().defaultRandom(),
  key: text().notNull().unique(),
  count: integer().notNull(),
  // In milliseconds since 1970.
  lastRequest: bigint("last_request", { mode: "number" }).notNull(),
})
