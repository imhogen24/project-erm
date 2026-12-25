import { createDatabase } from "./index"
import { assertLocal } from "./local"
import { databaseNameOf, maintenanceUrl } from "./test-workers"

// Creates a local database when the server does not have it yet, and says
// whether it did. docker/postgres/init.sql makes Academy's databases only on a
// new Postgres volume; a computer that already ran the ERM has an older one.
export async function createDatabaseIfMissing(url: string): Promise<boolean> {
  assertLocal(url, "create")

  const name = databaseNameOf(url)
  const server = createDatabase(maintenanceUrl(url))

  try {
    const { rowCount } = await server.pool.query(
      "SELECT 1 FROM pg_database WHERE datname = $1",
      [name]
    )

    if (rowCount) {
      return false
    }

    await server.pool.query(`CREATE DATABASE "${name}"`)

    return true
  } finally {
    await server.pool.end()
  }
}
