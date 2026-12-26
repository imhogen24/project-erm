import type { Workbook } from "@/db/workbook-list"
import { env } from "@/env"

type ToolIds = Partial<Record<Workbook, readonly string[]>>

// The IDs of each workbook's screens, in the order the menu lists them. Who may
// do what with them (app-definition.ts) is made from this. The stage that builds
// a workbook adds its IDs here, and nothing else about permissions.
const built: ToolIds = {}

// Small screens that show the tool page works, in development and tests only.
// The stage that builds a workbook deletes that workbook's samples, here and in
// workbooks/<workbook>/samples.ts.
const samples: ToolIds = {
  "02A": ["S1", "S2"],
  "02B": ["S3"],
}

export const hasSamples = env.NODE_ENV !== "production"

export const workbookTools: ToolIds = hasSamples
  ? { ...samples, ...built }
  : built
