import { nextNumber as nextSequenceNumber } from "@imhogen/engine/numbering"
import type { Transaction } from "@imhogen/engine/audit"

import { sequences } from "@/lib/sequences"

// The next number of one of the ERM's sequences, such as IMHO-INV26-003.
export function nextNumber(
  transaction: Pick<Transaction, "insert">,
  name: string,
  when: Date = new Date()
): Promise<string> {
  return nextSequenceNumber(transaction, sequences, name, when)
}
