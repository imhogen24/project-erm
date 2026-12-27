import { z } from "zod"

import { workbooks, type Workbook } from "@/db/workbook-list"

// What a set of minutes points at in the project: a screen, a row of one, or a check of
// a phase. It is kept as one text, so a table's cell holds it like any answer.

const link = z.union([
  z.tuple([z.literal("screen"), z.string().min(1)]),
  z.tuple([
    z.literal("row"),
    z.string().min(1),
    z.string().min(1),
    z.string().min(1),
  ]),
  z.tuple([z.literal("check"), z.enum(workbooks), z.string().min(1)]),
])

export const screenLink = (toolId: string) => JSON.stringify(["screen", toolId])

export const rowLink = (toolId: string, table: string, key: string) =>
  JSON.stringify(["row", toolId, table, key])

export const checkLink = (workbook: Workbook, id: string) =>
  JSON.stringify(["check", workbook, id])

// Undefined for a text that is none.
export function readLink(text: string) {
  try {
    return link.safeParse(JSON.parse(text)).data
  } catch {
    return undefined
  }
}

// One record that can be picked.
export type LinkTarget = {
  link: string
  // "P1.6 · DS-014", which is what is kept.
  name: string
  // The row's own words, such as what a specification measures.
  words?: string
  path: string
}

// Where the minutes keep the name and role a student had when picked, beside the names
// of the linked records.
export const memberKey = (personId: string) => `member:${personId}`

export const isRow = (text: string) => readLink(text)?.[0] === "row"
