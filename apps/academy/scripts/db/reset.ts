import { createDatabase } from "../../db"
import { assertLocal } from "../../db/local"
import { migrationsSchema } from "../../db/migration-history"
import { databaseNameOf } from "../../db/test-workers"

const url = process.env.DATABASE_URL

if (!url) {
  throw new Error("DATABASE_URL is not set")
}

assertLocal(url, "reset")

const database = createDatabase(url)

await database.pool.query(`DROP SCHEMA IF EXISTS ${migrationsSchema} CASCADE`)

await database.pool.query("DROP SCHEMA IF EXISTS public CASCADE")

await database.pool.query("CREATE SCHEMA public")

await database.pool.end()

console.log(`${databaseNameOf(url)} wiped.`)
