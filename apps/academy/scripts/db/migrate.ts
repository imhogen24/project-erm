import { applyMigrations } from "../../db/migrate"

const url = process.argv[2] ?? process.env.DATABASE_URL

if (!url) {
  throw new Error("DATABASE_URL is not set")
}

await applyMigrations(url)
