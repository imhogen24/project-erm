import { workerDatabaseUrl } from "./db/test-workers"

// Each worker points the tests at its own copy of the test database, made
// by vitest.global-setup.ts. The first file in a worker keeps the base URL,
// so the files after it in the same worker find the same copy.
const base =
  process.env.ACADEMY_TEST_BASE_DATABASE_URL ??
  process.env.ACADEMY_TEST_DATABASE_URL

if (base) {
  process.env.ACADEMY_TEST_BASE_DATABASE_URL = base
  process.env.ACADEMY_TEST_DATABASE_URL = workerDatabaseUrl(
    base,
    process.env.VITEST_POOL_ID ?? "1"
  )
}
