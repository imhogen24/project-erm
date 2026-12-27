import { createDatabase, type Database } from "@/db"
import { env } from "@/env"

let database: Database | undefined

const defaultDatabase = () => {
  database ??= createDatabase(env.DATABASE_URL)

  return database
}

let activeDatabase: () => Database = defaultDatabase

// Built on first use, so a build that never reads the database needs no URL.
export function getDatabase() {
  return activeDatabase()
}

// Lets a test swap in a database reader (such as one that throws on any use)
// to prove a public page never touches the database.
export async function withDatabase<Result>(
  reader: () => Database,
  run: () => Promise<Result> | Result
): Promise<Result> {
  const previous = activeDatabase

  activeDatabase = reader

  try {
    return await run()
  } finally {
    activeDatabase = previous
  }
}
