import type { TableField } from "@imhogen/engine/tools/define-tool"

import { SCOPE_AND_TWI } from "@/lib/tool-id"

import {
  keptId,
  list,
  longText,
  NO,
  OPEN,
  register,
  resultOf,
  rolePick,
  text,
  workedOut,
  YES,
} from "../settled-tables"
import { sopPick, SOPS } from "./scope-tables"

// The tables of P7.3 SOP Review & Release as data, which the screen, its rules and the
// checks read (lib/sop-release.ts).

export const CLOSED = "Closed"

export const LEAST_REVIEWS = 1

export const corrections = register({
  key: "corrections",
  label: "Operator & technical walkthrough corrections log",
  least: LEAST_REVIEWS,
  limit: "min_walkthrough_reviews",
  plural: "reviews",
  settledWhen: { status: CLOSED },
  count: { key: "correctionsClosed", label: "Corrections closed" },
  columns: [
    keptId("Rev ID", "REV-", "lastReview"),
    {
      key: "date",
      label: "Date",
      type: "date",
      notFuture: true,
      required: true,
    },
    sopPick("SOP Reviewed"),
    text("reviewer", "Reviewer / User"),
    longText("feedback", "Feedback / Ambiguity Found"),
    longText("action", "Corrective Action Applied"),
    rolePick("owner", "Owner"),
    list("status", "Status", [CLOSED, OPEN], OPEN, { [CLOSED]: "good" }),
  ],
})

export const RELEASE = "release"

const yesOrNo = { [YES]: "good", [NO]: "bad" } as const

// One row for each SOP of P7.1. What is typed stays with its ID (lib/followed-rows.ts).
export const releaseTable: TableField = {
  key: RELEASE,
  label: "Controlled visual SOP release register",
  type: "table",
  required: true,
  rowsFrom: { tool: SCOPE_AND_TWI, field: SOPS, keyedBy: "id" },
  columns: [
    {
      key: "id",
      label: "SOP ID",
      type: "text",
      systemFilled: true,
      isShort: true,
    },
    workedOut("name", "Process Node / Area"),
    { ...workedOut("rev", "Rev"), isShort: true },
    text("title", "Controlled SOP Title"),
    text("location", "Line-Side Display Location"),
    resultOf("synced", "LOTO & PPE Synced?", yesOrNo),
    resultOf("visuals", "Visual OPL Attached?", yesOrNo),
    rolePick("owner", "Owner"),
    list("issued", "Issued?", [YES, NO], NO, { [YES]: "good" }),
  ],
}
