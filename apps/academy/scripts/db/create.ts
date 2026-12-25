import { createDatabaseIfMissing } from "../../db/create-database"
import { databaseNameOf } from "../../db/test-workers"

for (const name of ["DATABASE_URL", "ACADEMY_TEST_DATABASE_URL"]) {
  const url = process.env[name]

  if (!url) {
    throw new Error(`${name} is not set`)
  }

  if (await createDatabaseIfMissing(url)) {
    console.log(`${databaseNameOf(url)} created.`)
  }
}
