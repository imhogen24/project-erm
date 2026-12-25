// Academy's engine setup: its app definition and record hooks.
import "@/lib/tools"

import { seed } from "./seed-users"

const url = process.env.DATABASE_URL

if (!url) {
  throw new Error("DATABASE_URL is not set")
}

await seed(url)

console.log("Screens to check: docs/ACADEMY_TEST_ACCOUNTS/_.md")
