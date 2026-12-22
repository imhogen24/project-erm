import { sql } from "drizzle-orm"

import type { Transaction } from "../db"
import { counters } from "../db/schema"
import { EngineError } from "../errors/engine-error"

import { formatNumber, periodOf, type Sequence } from "./sequences"

// The next number of the named sequence for the year `when` falls in, such
// as IMHO-INV26-003. The count is raised in the same statement that reads
// it, so a second caller waits for this transaction and gets the one after.
// A transaction that rolls back gives its count back.
export async function nextNumber(
  transaction: Pick<Transaction, "insert">,
  sequences: Readonly<Record<string, Sequence>>,
  name: string,
  when: Date = new Date()
): Promise<string> {
  const sequence = Object.hasOwn(sequences, name) ? sequences[name] : undefined

  if (!sequence) {
    throw new EngineError("INVALID_INPUT", `No running sequence named ${name}`)
  }

  const period = periodOf(when)

  const [counter] = await transaction
    .insert(counters)
    .values({ name, period, value: 1 })
    .onConflictDoUpdate({
      target: [counters.name, counters.period],
      set: { value: sql`${counters.value} + 1` },
    })
    .returning({ value: counters.value })

  return formatNumber(sequence, period, counter!.value)
}
