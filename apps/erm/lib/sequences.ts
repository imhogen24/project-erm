import { fileNamePart } from "@/lib/archive"

import type { Sequence } from "@imhogen/engine/numbering/sequences"

export {
  formatNumber,
  periodOf,
  type Sequence,
} from "@imhogen/engine/numbering/sequences"

// The ERM's running numbers, each named, such as "invoice".
export const sequences = {
  invoice: { prefix: "IMHO-INV", digits: 3 },
  receipt: { prefix: "IMHO-REC", digits: 3 },
  rfq: { prefix: "IMHO-RFQ", digits: 3 },
  po: { prefix: "IMHO-PO", digits: 3 },
  // A D9.5 NCR, such as IMHO-NCR-26-012.
  ncr: { prefix: "IMHO-NCR-", digits: 3 },
} satisfies Record<string, Sequence>

export type SequenceName = keyof typeof sequences

export function isSequenceName(name: string): name is SequenceName {
  return Object.hasOwn(sequences, name)
}

// The file name of a numbered document sent to a client, such as
// IMHO_INV26_002_AcmeFoods.pdf for invoice IMHO-INV26-002 to Acme Foods.
// The client's name keeps only the letters and digits a file name can hold.
// `unnumbered` stands in for a number not given yet.
export function numberedFileName(
  number: string,
  clientName: string,
  unnumbered: string
): string {
  const part = number.trim().replaceAll(/[^A-Za-z0-9]+/g, "_")

  return `${part || unnumbered}_${fileNamePart(clientName) || "Client"}.pdf`
}
