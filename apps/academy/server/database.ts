import { createDatabase } from "@/db"
import { env } from "@/env"

let database: ReturnType<typeof createDatabase> | undefined

// Built on first use, so a build that never reads the database needs no URL.
export function getDatabase() {
  database ??= createDatabase(env.DATABASE_URL)

  return database
}
