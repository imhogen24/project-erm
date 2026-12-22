import type { NodePgDatabase } from "drizzle-orm/node-postgres"

import type * as schema from "./schema"

// The database the engine's functions are given. It is typed on the shared
// tables only, so an app's own database, which also has the app's tables,
// fits here.
export type Database = NodePgDatabase<typeof schema>

export type Transaction = Parameters<Parameters<Database["transaction"]>[0]>[0]
