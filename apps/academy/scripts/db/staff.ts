// Academy's engine setup: its app definition and record hooks.
import "@/lib/tools"

import { isEngineError } from "@imhogen/engine/errors"

import { createDatabase } from "@/db"
import { databaseNameOf } from "@/db/test-workers"
import { addStaff, removeStaff } from "@/server/staff/staff"

// Gives or takes the IMHOGEN role, for the people who run Academy. Nothing is
// read from an env file: the database's address is given on the command line,
// so it never runs against a database by accident.
//
//   DATABASE_URL='postgres://…' bun run staff:add person@company.com
//   DATABASE_URL='postgres://…' bun run staff:remove person@company.com

const [command, email] = process.argv.slice(2)

const url = process.env.DATABASE_URL

if ((command !== "add" && command !== "remove") || !email || !url) {
  console.error(
    `Usage: DATABASE_URL=… bun run staff:${command === "remove" ? "remove" : "add"} email`
  )
  process.exit(1)
}

const database = createDatabase(url)

try {
  console.log(`Database: ${databaseNameOf(url)} on ${new URL(url).hostname}`)

  if (command === "add") {
    console.log(
      (await addStaff(database, email))
        ? `${email} is now IMHOGEN staff.`
        : `${email} is IMHOGEN staff already.`
    )
  } else {
    console.log(
      (await removeStaff(database, email))
        ? `${email} is no longer IMHOGEN staff.`
        : `${email} is not IMHOGEN staff.`
    )
  }
} catch (error) {
  if (!isEngineError(error)) {
    throw error
  }

  console.error(error.message)
  process.exitCode = 1
} finally {
  await database.pool.end()
}
