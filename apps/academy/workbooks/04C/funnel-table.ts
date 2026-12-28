import type { Column } from "@imhogen/engine/tools/define-tool"

import { resultOf } from "../settled-tables"

// The PRISMA 2020 funnel of P3.2: four fixed rows that nobody types in. Their numbers are
// worked out in record-counts.ts.

export const PASS = "Pass"

export const LOW = "Low"

export const funnelRows = [
  {
    stage: "1. Identified",
    description: "Total records retrieved across all P3.1 searches",
  },
  {
    stage: "2. Deduplicated",
    description: "Unique records entering the title and abstract screen",
  },
  { stage: "3. Full-Text Assessed", description: "Sources read in full" },
  {
    stage: "4. Included in Synthesis",
    description: "Final sources feeding the evidence on P3.3",
  },
]

const number = (key: string, label: string): Column => ({
  key,
  label,
  type: "text",
  systemFilled: true,
  isShort: true,
})

export const funnelTable = {
  key: "funnel",
  label: "PRISMA 2020 screening funnel & eligibility gate",
  type: "table" as const,
  readOnly: true as const,
  fixedRows: funnelRows,
  columns: [
    { key: "stage", label: "PRISMA Stage", type: "text" as const },
    { key: "description", label: "Description", type: "longText" as const },
    number("count", "Record Count"),
    number("share", "Share of Unique (%)"),
    number("drop", "Exclusion / Drop"),
    number("target", "Target Min"),
    {
      ...resultOf("compliance", "Compliance", { [PASS]: "good", [LOW]: "bad" }),
      warnsOn: [LOW],
    },
  ],
}
