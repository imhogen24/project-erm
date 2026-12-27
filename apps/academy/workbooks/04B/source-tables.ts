import type { JsonObject } from "@imhogen/engine/db/schema"

import { tableOf } from "@/lib/gate"

import {
  keptId,
  list,
  longText,
  NO,
  OPEN,
  register,
  resultOf,
  rolePick,
  rowStates,
  text,
  totalsOf,
  YES,
} from "../settled-tables"

// The two tables of P2.2 as data, and what the app fills in on their rows.

const ACCEPTED = "Accepted"

const EXCLUDED = "Excluded"

const RESOLVED = "Resolved"

const CLOSED = "Closed"

// Verified and left out of the work is an honest answer, so it settles a source.
export const sources = register({
  key: "sources",
  label: "Legacy technical records & source audit",
  least: 5,
  plural: "sources",
  settledWhen: { verified: YES },
  count: { key: "verifiedSources", label: "Sources verified" },
  columns: [
    keptId("Src ID", "SRC-", "lastSource"),
    text("title", "Document / Record Title"),
    text("origin", "Origin / Author"),
    text("revision", "Rev / Year"),
    longText("relevance", "Relevance to Investigation"),
    list("verified", "Verified?", [YES, NO], NO, { [YES]: "good" }),
    list("usable", "Usable?", [YES, NO], NO, { [YES]: "good" }),
    resultOf("audit", "Audit Status", { [ACCEPTED]: "good", [EXCLUDED]: null }),
  ],
})

export const limitations = register({
  key: "limitations",
  label: "Remaining information gaps & data limitations",
  least: 4,
  plural: "limitations",
  settledWhen: { status: CLOSED },
  count: { key: "closedLimitations", label: "Limitations closed" },
  columns: [
    keptId("Lim ID", "LIM-", "lastLimitation"),
    longText("description", "Limitation / Gap Description"),
    list(
      "evidence",
      "Evidence Class",
      ["Measured Fact", "Stakeholder Est.", "Known Gap"],
      undefined,
      { "Measured Fact": "good" }
    ),
    text("impact", "Impact on P3–P5"),
    longText("mitigation", "Mitigation / Downstream Route"),
    rolePick("owner", "Owner"),
    list("status", "Status", [OPEN, CLOSED], OPEN),
    resultOf("check", "Gate Check", { [RESOLVED]: "good", [OPEN]: null }),
  ],
})

const sourceTotals = totalsOf(sources, limitations)

const auditOf = (row: JsonObject) =>
  row.verified === YES && row.usable === YES ? ACCEPTED : EXCLUDED

// What the app fills in on P2.2 as it is typed.
export function sourceValues(payload: JsonObject): JsonObject {
  const finished = rowStates(sources, payload)
  const closed = rowStates(limitations, payload)

  const audits = tableOf(payload, "sources").map((row, index) =>
    finished[index]!.isFinished ? auditOf(row) : "-"
  )

  const countOf = (audit: string) =>
    String(audits.filter((each) => each === audit).length)

  return {
    sources: tableOf(payload, "sources").map((row, index) => ({
      ...row,
      audit: audits[index]!,
    })),
    limitations: tableOf(payload, "limitations").map((row, index) => ({
      ...row,
      check: closed[index]!.isSettled ? RESOLVED : OPEN,
    })),
    ...sourceTotals(payload),
    acceptedSources: countOf(ACCEPTED),
    excludedSources: countOf(EXCLUDED),
  }
}
