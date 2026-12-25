import { availableParallelism } from "node:os"

// How many test files run at once, each in a worker with its own copy of
// the test database, so one file's data never meets another's. At most four:
// the ERM's tests run at the same time on the same server, and together they
// stay inside Postgres's limit on connections.
export const testWorkers = Math.max(1, Math.min(availableParallelism(), 4))

// The database a worker uses: the test database's name with the worker's
// number, such as academy_test_w3.
export function workerDatabaseUrl(base: string, worker: number | string) {
  const url = new URL(base)

  url.pathname = `/${databaseNameOf(base)}_w${worker}`

  return url.toString()
}

export function databaseNameOf(url: string) {
  return decodeURIComponent(new URL(url).pathname.slice(1))
}

// The server's own maintenance database, to create and drop others from.
export function maintenanceUrl(base: string) {
  const url = new URL(base)

  url.pathname = "/postgres"

  return url.toString()
}
