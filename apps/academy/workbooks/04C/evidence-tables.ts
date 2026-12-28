import type { JsonObject } from "@imhogen/engine/db/schema"
import { z } from "zod"

import { tableOf, type GateWork } from "@/lib/gate"
import {
  EVIDENCE_AND_PRIOR_ART,
  RESEARCH_AIMS,
  SOURCE_SCREENING,
} from "@/lib/tool-id"

import {
  keptId,
  list,
  longText,
  NO,
  register,
  rowStates,
  text,
  totalsOf,
  YES,
} from "../settled-tables"
import { INCLUDED, sources } from "./source-table"

// The two tables of P3.3 as data, and what the app works out from them.

type Records = GateWork["records"]

const written = z.string().catch("")

export const NO_LEGAL_CLAIM = "No (Tech Only)"

export const BLOCKED_LEGAL_CLAIM = "Blocked (Legal Claim)"

export const REVIEWED = "Reviewed"

const PENDING = "Pending"

export const evidence = register({
  key: "evidence",
  label: "Evidence extraction matrix",
  least: 6,
  limit: "min_evidence_rows",
  plural: "evidence rows",
  settledWhen: { verified: YES },
  earlierScreens: [RESEARCH_AIMS],
  count: { key: "citationsVerified", label: "Citations verified" },
  columns: [
    keptId("Evid ID", "EVD-", "lastEvidence"),
    {
      key: "source",
      label: "Source",
      type: "select",
      options: [],
      storesId: true,
      optionsFrom: [
        {
          tool: SOURCE_SCREENING,
          field: sources.field.key,
          column: "id",
          describedBy: "title",
          onlyWhere: { column: "stage", is: INCLUDED },
        },
      ],
      required: true,
    },
    {
      key: "questions",
      label: "Linked RQ",
      type: "select",
      multiple: true,
      options: [],
      optionsFrom: [
        {
          tool: RESEARCH_AIMS,
          field: "questions",
          column: "id",
          describedBy: "question",
        },
      ],
      required: true,
    },
    longText("methodology", "Methodology / Experimental Basis"),
    longText("findings", "Quantitative Findings & Parameters"),
    longText("assumptions", "Assumptions & Limits"),
    text("theme", "Theme"),
    list("verified", "Cite Verified?", [YES, NO], NO, { [YES]: "good" }),
  ],
})

export const priorArt = register({
  key: "priorArt",
  label: "Technical prior-art & patent comparison",
  least: 4,
  plural: "prior-art rows",
  settledWhen: { legalClaim: NO_LEGAL_CLAIM, status: REVIEWED },
  count: { key: "priorArtReviewed", label: "Prior art reviewed" },
  columns: [
    keptId("Prior-Art ID", "PAT-", "lastPriorArt"),
    text("reference", "Patent / Legacy Ref"),
    longText("mechanism", "Mechanism / Principle"),
    text("window", "Operating Window"),
    longText("strength", "Technical Strength"),
    longText("gap", "Technical Gap / Limitation"),
    {
      key: "legalClaim",
      label: "Legal FTO Claim?",
      type: "select",
      options: [NO_LEGAL_CLAIM, BLOCKED_LEGAL_CLAIM],
      required: true,
      tones: { [NO_LEGAL_CLAIM]: "good", [BLOCKED_LEGAL_CLAIM]: "bad" },
      warnsOn: [BLOCKED_LEGAL_CLAIM],
    },
    list("status", "Status", [REVIEWED, PENDING], PENDING),
  ],
})

// Finished rows of P3.3 with Cite Verified? on Yes whose source is still Included on
// P3.2. Both P3.4 and the checks read these IDs.
export function provenEvidence(records: Records): Set<string> {
  const states = rowStates(evidence, records[EVIDENCE_AND_PRIOR_ART], records)

  return new Set(
    states.flatMap(({ id, isSettled }) => (isSettled && id !== "" ? [id] : []))
  )
}

// Included sources of P3.2 that no row of the evidence matrix picks, or "-".
export function unpickedSources(
  payload: JsonObject | undefined,
  records: Records
): string {
  const picked = new Set(
    tableOf(payload, evidence.field.key)
      .map((row) => written.parse(row.source).trim())
      .filter((id) => id !== "")
  )

  const missing = tableOf(records[SOURCE_SCREENING], sources.field.key).flatMap(
    (row) => {
      const id = written.parse(row.id).trim()

      return id !== "" && row.stage === INCLUDED && !picked.has(id) ? [id] : []
    }
  )

  return missing.length === 0 ? "-" : missing.join(", ")
}

// Rows of prior art marked Blocked (Legal Claim), by their ID.
export const legalClaims = (payload: JsonObject | undefined): string[] =>
  tableOf(payload, priorArt.field.key).flatMap((row) =>
    row.legalClaim === BLOCKED_LEGAL_CLAIM ? [written.parse(row.id)] : []
  )

const evidenceCounts = totalsOf(evidence, priorArt)

// What the app fills in on P3.3 as it is typed. `records` holds P3.2 as it is saved.
export function evidenceValues(
  payload: JsonObject,
  { records }: GateWork
): JsonObject {
  return {
    ...evidenceCounts(payload, records),
    unpickedSources: unpickedSources(payload, records),
  }
}
