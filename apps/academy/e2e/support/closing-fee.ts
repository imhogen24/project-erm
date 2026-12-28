import type { Database } from "@/db"
import { unlockCleanCopy } from "@/server/workspaces/clean-copy"

// As if the closing fee of a project was paid, for a test about what comes after it.
export const settleClosingFee = (database: Database, projectId: string) =>
  database.transaction((transaction) => unlockCleanCopy(transaction, projectId))
