import type { JsonObject } from "@imhogen/engine/db/schema"
import { picksOf } from "@imhogen/engine/fields/multi-pick"
import { z } from "zod"

import { tableOf, type GateWork } from "@/lib/gate"
import { EVIDENCE_AND_PRIOR_ART } from "@/lib/tool-id"

import {
  keptId,
  laterPhase,
  list,
  longText,
  NO,
  register,
  rolePick,
  text,
  totalsOf,
  YES,
} from "../settled-tables"
import { evidence, provenEvidence } from "./evidence-tables"

// The two tables of P3.4 as data, and what the app works out from them.

type Records = GateWork["records"]

const written = z.string().catch("")

const hasOnlyProven = (row: JsonObject, proven: ReadonlySet<string>) => {
  const picks = picksOf(written.parse(row.evidence))

  return picks.length > 0 && picks.every((id) => proven.has(id))
}

export const themes = register({
  key: "themes",
  label: "Thematic synthesis & conflicting evidence log",
  least: 4,
  plural: "themes",
  settledWhen: { verified: YES },
  traced: (payload, records) => {
    const proven = provenEvidence(records)

    return tableOf(payload, "themes").map((row) => hasOnlyProven(row, proven))
  },
  count: { key: "themesVerified", label: "Themes verified" },
  columns: [
    keptId("Synth ID", "SYN-", "lastTheme"),
    text("theme", "Technical Theme"),
    longText("consensus", "Consensus / Established Finding"),
    longText("conflicts", "Conflicts / Methodological Limits"),
    longText("implication", "Design Implication"),
    {
      key: "evidence",
      label: "Supporting Evid",
      type: "select",
      multiple: true,
      options: [],
      optionsFrom: [
        {
          tool: EVIDENCE_AND_PRIOR_ART,
          field: evidence.field.key,
          column: "id",
          describedBy: "findings",
          onlyWhere: { column: "verified", is: YES },
        },
      ],
      showUnpicked: "Evidence in no theme",
      required: true,
    },
    list("uncertainty", "Uncertainty", ["Low", "Medium", "High"]),
    list("verified", "Verified?", [YES, NO], NO, { [YES]: "good" }),
  ],
})

export const gaps = register({
  key: "gaps",
  label: "Residual knowledge gaps & downstream routing",
  least: 4,
  plural: "gaps",
  settledWhen: { routed: YES },
  count: { key: "gapsRouted", label: "Gaps routed" },
  columns: [
    keptId("Gap ID", "GAP-R", "lastGap"),
    longText("question", "Unresolved Question"),
    longText("whyOpen", "Why Literature Cannot Close It"),
    laterPhase("downstream", "Downstream Phase", { from: 4, multiple: false }),
    text("method", "Planned Method"),
    rolePick("owner", "Owner"),
    list("priority", "Priority", ["High", "Medium", "Low"]),
    list("routed", "Routed?", [YES, NO], NO, { [YES]: "good" }),
  ],
})

// Themes with a written Consensus that pick no evidence, or pick a row that is not
// proven.
export function uncitedClaims(
  payload: JsonObject | undefined,
  records: Records
): string[] {
  const proven = provenEvidence(records)

  return tableOf(payload, themes.field.key).flatMap((row) =>
    written.parse(row.consensus).trim() !== "" && !hasOnlyProven(row, proven)
      ? [written.parse(row.id)]
      : []
  )
}

const synthesisCounts = totalsOf(themes, gaps)

// What the app fills in on P3.4 as it is typed. `records` holds P3.2 and P3.3 as saved.
export function synthesisValues(
  payload: JsonObject,
  { records }: GateWork
): JsonObject {
  return {
    ...synthesisCounts(payload, records),
    uncitedClaims: String(uncitedClaims(payload, records).length),
  }
}
