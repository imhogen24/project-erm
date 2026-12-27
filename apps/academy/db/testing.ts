import { createDatabase } from "./index"
import { people, systemPerson } from "./schema"

// CI gives every app the same TEST_DATABASE_URL, the ERM's. Academy reads only
// a variable of its own, so its tests can never empty the ERM's test database.
export function testDatabaseUrl(): string {
  const url = process.env.ACADEMY_TEST_DATABASE_URL

  if (!url) {
    throw new Error(
      "ACADEMY_TEST_DATABASE_URL is not set. Run tests with `bun run test`."
    )
  }

  return url
}

export function createTestDatabase() {
  return createDatabase(testDatabaseUrl())
}

type TestDatabase = ReturnType<typeof createTestDatabase>

// Deleting the few rows a test leaves takes a millisecond or two, where TRUNCATE
// makes new files for every table. As a replica the server runs no triggers and
// checks no links between tables, so the order does not matter and the logs that
// only grow can be emptied too.
const EMPTY = `
  SET LOCAL session_replication_role = replica;
  FOR name IN SELECT tablename FROM pg_tables WHERE schemaname = 'public' LOOP
    EXECUTE format('DELETE FROM public.%I', name);
  END LOOP;
`

const run = (database: TestDatabase, steps: string) =>
  database.pool.query(`DO $$ DECLARE name text; BEGIN ${steps} END $$`)

// Empties every table in the public schema so each test starts clean.
export async function resetTestData(database: TestDatabase) {
  await run(database, EMPTY)
}

let starts = 0

// What the tests of a file start from. `build` makes it once, through the app's
// own functions, which takes a second or more. Every later call puts the same
// rows back from a copy, which takes a few milliseconds, and returns the same
// value. So no test sees what another one did, and only the first one waits.
export function startOf<T>(
  database: TestDatabase,
  build: () => Promise<T>
): () => Promise<T> {
  let start: { copy: string; value: T } | undefined

  return async () => {
    if (!start) {
      const value = await build()

      // Numbered for each file. The files a worker runs share its database, one
      // after the other, so a copy with this name can be an earlier file's.
      starts += 1

      const made = { copy: `start_${starts}`, value: structuredClone(value) }

      await run(
        database,
        `
          SET LOCAL client_min_messages = warning;
          DROP SCHEMA IF EXISTS ${made.copy} CASCADE;
          CREATE SCHEMA ${made.copy};
          FOR name IN SELECT tablename FROM pg_tables WHERE schemaname = 'public' LOOP
            EXECUTE format('CREATE UNLOGGED TABLE ${made.copy}.%I AS TABLE public.%I', name, name);
          END LOOP;
        `
      )

      start = made

      return value
    }

    await run(
      database,
      `
        ${EMPTY}
        FOR name IN SELECT tablename FROM pg_tables WHERE schemaname = '${start.copy}' LOOP
          EXECUTE format('INSERT INTO public.%I SELECT * FROM ${start.copy}.%I', name, name);
        END LOOP;
      `
    )

    return structuredClone(start.value)
  }
}

// resetTestData empties `people`, which takes the system person the
// migrations made with it. A test that acts as the system puts it back.
export async function restoreSystemPerson(database: TestDatabase) {
  await database
    .insert(people)
    .values({
      id: systemPerson.id,
      name: systemPerson.name,
      email: systemPerson.email,
    })
    .onConflictDoNothing()
}
