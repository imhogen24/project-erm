import type { Transaction } from "./audit/audit"
import type { Database } from "./db"
import type { Transport } from "./email/send"

// What every engine action runs with. The app comes from `getApp()` and the
// project from the record or input, so neither is passed twice. `actor` is a
// person, the System or a job. `transport` is how its emails go out once the
// change is saved.
export type ActionContext = {
  database: Database
  actor: string
  transport?: Transport
}

// The same, for an action that runs inside its caller's transaction. The
// caller sends any emails after it commits.
export type TransactionContext = {
  transaction: Transaction
  actor: string
}
