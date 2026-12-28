import type { JsonObject } from "@imhogen/engine/db/schema"
import { withGivenIds } from "@imhogen/engine/records/kept-ids"
import { getTool } from "@imhogen/engine/tools/registry"
import { describe, expect, it } from "vitest"
import { z } from "zod"

import { gateOf } from "@/lib/gates"
import { limitedRowProblems, withLimitedRows } from "@/lib/limited-rows"
import { liveValues } from "@/lib/live-values"
import {
  limitFieldsOf,
  limitsOfRoute,
  startingLimits,
} from "@/lib/project-limits"
import {
  EVIDENCE_AND_PRIOR_ART,
  SEARCH_STRATEGY,
  SOURCE_SCREENING,
  SYNTHESIS_AND_GAPS,
} from "@/lib/tool-id"
import "@/lib/tools"
import { sampleEvidence, sampleSynthesis } from "@/scripts/db/seed-evidence"
import { sampleScreening, sampleSearch } from "@/scripts/db/seed-literature"

import { questions as researchQuestions } from "../04A/inquiry-tables"
import { gaps as problemGaps } from "../04A/tables"
import {
  BLOCKED_LEGAL_CLAIM,
  legalClaims,
  NO_LEGAL_CLAIM,
  provenEvidence,
  unpickedSources,
} from "./evidence-tables"
import { gaps as synthesisGaps, uncitedClaims } from "./synthesis-tables"

const rowsOf = z.array(z.record(z.string(), z.json()))

type Phase = Record<string, JsonObject>

const SAMPLE = {
  [SEARCH_STRATEGY]: withGivenIds(SEARCH_STRATEGY, undefined, sampleSearch),
  [SOURCE_SCREENING]: withGivenIds(
    SOURCE_SCREENING,
    undefined,
    sampleScreening
  ),
  [EVIDENCE_AND_PRIOR_ART]: withGivenIds(
    EVIDENCE_AND_PRIOR_ART,
    undefined,
    sampleEvidence
  ),
  [SYNTHESIS_AND_GAPS]: withGivenIds(
    SYNTHESIS_AND_GAPS,
    undefined,
    sampleSynthesis
  ),
} satisfies Phase

const screenOf = {
  sources: SOURCE_SCREENING,
  evidence: EVIDENCE_AND_PRIOR_ART,
  priorArt: EVIDENCE_AND_PRIOR_ART,
  themes: SYNTHESIS_AND_GAPS,
  gaps: SYNTHESIS_AND_GAPS,
} as const

type Table = keyof typeof screenOf

type Change = (phase: Phase) => Phase

const withRows =
  (
    table: Table,
    change: (rows: z.output<typeof rowsOf>) => JsonObject[]
  ): Change =>
  (phase) => {
    const toolId = screenOf[table]

    return {
      ...phase,
      [toolId]: {
        ...phase[toolId],
        [table]: change(rowsOf.parse(phase[toolId]![table])),
      },
    }
  }

const cell = (table: Table, id: string, change: JsonObject) =>
  withRows(table, (rows) =>
    rows.map((row) => (row.id === id ? { ...row, ...change } : row))
  )

const without = (table: Table, ...ids: string[]) =>
  withRows(table, (rows) => rows.filter(({ id }) => !ids.includes(String(id))))

const after = (...changes: Change[]) =>
  changes.reduce<Phase>((phase, change) => change(phase), SAMPLE)

const shown = (
  toolId: string,
  phase: Phase = SAMPLE,
  limits = startingLimits
) => liveValues(toolId, phase[toolId]!, { records: phase, limits })!

const run = (id: string, phase: Phase = SAMPLE, limits = startingLimits) =>
  gateOf("04C")
    .checks.find((each) => each.id === id)!
    .run({ records: phase, limits })

describe("P3.3 Evidence & Prior Art", () => {
  it("counts the sheet's sample as 8 of 8 citations verified, - unpicked, and 4 of 4 prior art", () => {
    expect([...provenEvidence(SAMPLE)]).toEqual([
      "EVD-01",
      "EVD-02",
      "EVD-03",
      "EVD-04",
      "EVD-05",
      "EVD-06",
      "EVD-07",
      "EVD-08",
    ])
    expect(shown(EVIDENCE_AND_PRIOR_ART)).toEqual({
      citationsVerified: "8 of 8",
      unpickedSources: "-",
      priorArtReviewed: "4 of 4",
    })
  })

  it("drops a row from proven evidence when Cite Verified? is No or a required cell is empty", () => {
    const unverified = after(cell("evidence", "EVD-02", { verified: "No" }))

    expect(provenEvidence(unverified).has("EVD-02")).toBe(false)
    expect(shown(EVIDENCE_AND_PRIOR_ART, unverified)).toMatchObject({
      citationsVerified: "7 of 8",
      unpickedSources: "-",
    })

    const incomplete = after(cell("evidence", "EVD-03", { methodology: " " }))

    expect(provenEvidence(incomplete).has("EVD-03")).toBe(false)
    expect(shown(EVIDENCE_AND_PRIOR_ART, incomplete).citationsVerified).toBe(
      "7 of 8"
    )
  })

  it("drops a row from proven evidence when its source is no longer Included on P3.2", () => {
    const pending = after(cell("sources", "LIT-05", { stage: "Pending" }))

    expect(provenEvidence(pending).has("EVD-05")).toBe(false)
    expect(shown(EVIDENCE_AND_PRIOR_ART, pending)).toMatchObject({
      citationsVerified: "7 of 8",
      unpickedSources: "-",
    })
  })

  it("lists Included sources with no evidence when an evidence row is removed", () => {
    const removed = after(without("evidence", "EVD-08"))

    expect(unpickedSources(removed[EVIDENCE_AND_PRIOR_ART], removed)).toBe(
      "LIT-08"
    )
    expect(shown(EVIDENCE_AND_PRIOR_ART, removed)).toMatchObject({
      citationsVerified: "7 of 7",
      unpickedSources: "LIT-08",
    })

    const twoRemoved = after(without("evidence", "EVD-02", "EVD-08"))

    expect(shown(EVIDENCE_AND_PRIOR_ART, twoRemoved).unpickedSources).toBe(
      "LIT-02, LIT-08"
    )
  })

  it("counts prior art only when finished, Reviewed and No (Tech Only), and names legal claims", () => {
    const legal = after(
      cell("priorArt", "PAT-02", { legalClaim: BLOCKED_LEGAL_CLAIM })
    )

    expect(legalClaims(legal[EVIDENCE_AND_PRIOR_ART])).toEqual(["PAT-02"])
    expect(shown(EVIDENCE_AND_PRIOR_ART, legal).priorArtReviewed).toBe("3 of 4")

    const pending = after(cell("priorArt", "PAT-01", { status: "Pending" }))

    expect(legalClaims(pending[EVIDENCE_AND_PRIOR_ART])).toEqual([])
    expect(shown(EVIDENCE_AND_PRIOR_ART, pending).priorArtReviewed).toBe(
      "3 of 4"
    )

    const empty = after(cell("priorArt", "PAT-03", { legalClaim: "" }))

    expect(shown(EVIDENCE_AND_PRIOR_ART, empty).priorArtReviewed).toBe("3 of 4")
  })

  it("sets the right notice, warning tone and required canvas on P3.3", () => {
    const tool = getTool(EVIDENCE_AND_PRIOR_ART)!
    const priorArtField = tool.fields.find(({ key }) => key === "priorArt")!

    expect(
      tool.fields.find(({ key }) => key === "notice")
    ).toMatchObject({
      type: "instruction",
      content: expect.stringContaining("not a legal opinion"),
    })
    expect(
      tool.fields.find(({ key }) => key === "prismaDiagram")
    ).toMatchObject({
      type: "drawing",
      required: true,
    })
    expect(
      priorArtField.type === "table" &&
        priorArtField.columns.find(({ key }) => key === "legalClaim")
    ).toMatchObject({
      options: [NO_LEGAL_CLAIM, BLOCKED_LEGAL_CLAIM],
      tones: { [NO_LEGAL_CLAIM]: "good", [BLOCKED_LEGAL_CLAIM]: "bad" },
      warnsOn: [BLOCKED_LEGAL_CLAIM],
    })
  })
})

describe("P3.4 Synthesis & Gaps", () => {
  it("counts the sheet's sample as 4 of 4 themes, 0 uncited claims, and 4 of 4 gaps", () => {
    expect(uncitedClaims(SAMPLE[SYNTHESIS_AND_GAPS], SAMPLE)).toEqual([])
    expect(shown(SYNTHESIS_AND_GAPS)).toEqual({
      themesVerified: "4 of 4",
      uncitedClaims: "0",
      gapsRouted: "4 of 4",
    })
  })

  it.each([
    [
      "Cite Verified? of EVD-02 on No",
      after(cell("evidence", "EVD-02", { verified: "No" })),
      "7 of 8",
      "3 of 4",
      ["SYN-02"],
    ],
    [
      "LIT-05 changed to Pending on P3.2",
      after(cell("sources", "LIT-05", { stage: "Pending" })),
      "7 of 8",
      "3 of 4",
      ["SYN-01"],
    ],
    [
      "Verified? of SYN-03 on No",
      after(cell("themes", "SYN-03", { verified: "No" })),
      "8 of 8",
      "3 of 4",
      [],
    ],
    [
      "EVD-08 removed",
      after(without("evidence", "EVD-08")),
      "7 of 7",
      "3 of 4",
      ["SYN-04"],
    ],
  ])(
    "matches the worked-out table when %s",
    (_, phase, citations, themes, uncited) => {
      expect(shown(EVIDENCE_AND_PRIOR_ART, phase).citationsVerified).toBe(
        citations
      )
      expect(shown(SYNTHESIS_AND_GAPS, phase)).toMatchObject({
        themesVerified: themes,
        uncitedClaims: String(uncited.length),
      })
      expect(uncitedClaims(phase[SYNTHESIS_AND_GAPS], phase)).toEqual(uncited)
    }
  )

  it("counts a written consensus with no picked evidence as an uncited claim, and ignores an empty consensus", () => {
    const noEvid = after(cell("themes", "SYN-02", { evidence: "" }))

    expect(uncitedClaims(noEvid[SYNTHESIS_AND_GAPS], noEvid)).toEqual([
      "SYN-02",
    ])
    expect(shown(SYNTHESIS_AND_GAPS, noEvid)).toMatchObject({
      themesVerified: "3 of 4",
      uncitedClaims: "1",
    })

    const blankRow = after(
      cell("themes", "SYN-02", { consensus: "   ", evidence: "" })
    )

    expect(uncitedClaims(blankRow[SYNTHESIS_AND_GAPS], blankRow)).toEqual([])
    expect(shown(SYNTHESIS_AND_GAPS, blankRow)).toMatchObject({
      themesVerified: "3 of 4",
      uncitedClaims: "0",
    })
  })

  it("counts Gaps routed immediately as Routed? changes", () => {
    const unrouted = after(cell("gaps", "GAP-R02", { routed: "No" }))

    expect(shown(SYNTHESIS_AND_GAPS, unrouted).gapsRouted).toBe("3 of 4")
  })

  it("offers P4 to P7 as a single pick on P3.4 while keeping P2 to P7 multi-pick on 04A", () => {
    const gapDownstream = synthesisGaps.field.columns.find(
      ({ key }) => key === "downstream"
    )

    expect(gapDownstream).toMatchObject({
      type: "select",
      options: ["P4", "P5", "P6", "P7"],
      optionNames: {
        P4: "P4 Compare technologies",
        P5: "P5 Feasibility",
        P6: "P6 Experiments",
        P7: "P7 Proof of concept",
      },
    })
    expect(
      gapDownstream?.type === "select" && gapDownstream.multiple
    ).toBeFalsy()

    for (const column of [
      problemGaps.field.columns.find(({ key }) => key === "targetPhases"),
      researchQuestions.field.columns.find(({ key }) => key === "downstream"),
    ]) {
      expect(column).toMatchObject({
        type: "select",
        multiple: true,
        options: ["P2", "P3", "P4", "P5", "P6", "P7"],
      })
    }
  })

  it("pads Gap IDs with GAP-R prefix", () => {
    expect(
      rowsOf.parse(SAMPLE[SYNTHESIS_AND_GAPS].gaps).map(({ id }) => id)
    ).toEqual(["GAP-R01", "GAP-R02", "GAP-R03", "GAP-R04"])
  })
})

describe("CHK-04, CHK-05 and CHK-06", () => {
  it("all pass on the sheet's sample with the expected Found texts", () => {
    expect(run("CHK-04")).toEqual({ found: "8 of 8 evidence rows" })
    expect(run("CHK-05")).toEqual({
      found: "4 of 4 prior-art rows, 0 legal claims",
    })
    expect(run("CHK-06")).toEqual({
      found: "4 of 4 themes, 4 of 4 gaps, 0 uncited claims",
    })
  })

  it("CHK-04 fails on too few finished rows first, then on unverified or wrong-source rows", () => {
    const short = after(without("evidence", "EVD-06", "EVD-07", "EVD-08"))

    expect(run("CHK-04", short)).toEqual({
      found: "5 of 5 evidence rows",
      problem: "Only 5 of 6 evidence rows are complete.",
    })
    expect(
      run("CHK-04", SAMPLE, { ...startingLimits, min_evidence_rows: 9 })
    ).toEqual({
      found: "8 of 8 evidence rows",
      problem: "Only 8 of 9 evidence rows are complete.",
    })
    expect(
      run("CHK-04", after(cell("evidence", "EVD-02", { verified: "No" })))
    ).toEqual({
      found: "7 of 8 evidence rows",
      problem: "Not settled yet: EVD-02.",
    })
    expect(
      run("CHK-04", after(cell("sources", "LIT-05", { stage: "Pending" })))
    ).toEqual({
      found: "7 of 8 evidence rows",
      problem: "Not settled yet: EVD-05.",
    })
  })

  it("CHK-05 reports a legal claim first, even if rows are incomplete, then settledCheck messages", () => {
    const legal = after(
      cell("priorArt", "PAT-02", { legalClaim: BLOCKED_LEGAL_CLAIM })
    )

    expect(run("CHK-05", legal)).toEqual({
      found: "3 of 4 prior-art rows, 1 legal claim",
      problem:
        "Legal claim: PAT-02. Compare only how it works, and remove the claim.",
    })

    // Legal claim still leads when fewer than 4 rows are complete.
    const legalAndShort = after(
      without("priorArt", "PAT-04"),
      cell("priorArt", "PAT-02", { legalClaim: BLOCKED_LEGAL_CLAIM })
    )

    expect(run("CHK-05", legalAndShort)).toEqual({
      found: "2 of 3 prior-art rows, 1 legal claim",
      problem:
        "Legal claim: PAT-02. Compare only how it works, and remove the claim.",
    })

    expect(run("CHK-05", after(without("priorArt", "PAT-04")))).toEqual({
      found: "3 of 3 prior-art rows, 0 legal claims",
      problem: "Only 3 of 4 prior-art rows are complete.",
    })
    expect(
      run("CHK-05", after(cell("priorArt", "PAT-03", { status: "Pending" })))
    ).toEqual({
      found: "3 of 4 prior-art rows, 0 legal claims",
      problem: "Not settled yet: PAT-03.",
    })
  })

  it("CHK-06 reports uncited claims first, then incomplete tables, then unsettled rows", () => {
    expect(
      run("CHK-06", after(cell("evidence", "EVD-02", { verified: "No" })))
    ).toEqual({
      found: "3 of 4 themes, 4 of 4 gaps, 1 uncited claim",
      problem: "No verified evidence: SYN-02.",
    })
    expect(
      run("CHK-06", after(cell("sources", "LIT-05", { stage: "Pending" })))
    ).toEqual({
      found: "3 of 4 themes, 4 of 4 gaps, 1 uncited claim",
      problem: "No verified evidence: SYN-01.",
    })
    expect(run("CHK-06", after(without("evidence", "EVD-08")))).toEqual({
      found: "3 of 4 themes, 4 of 4 gaps, 1 uncited claim",
      problem: "No verified evidence: SYN-04.",
    })
    expect(run("CHK-06", after(without("themes", "SYN-04")))).toEqual({
      found: "3 of 3 themes, 4 of 4 gaps, 0 uncited claims",
      problem: "Only 3 of 4 themes are complete.",
    })
    expect(run("CHK-06", after(without("gaps", "GAP-R04")))).toEqual({
      found: "4 of 4 themes, 3 of 3 gaps, 0 uncited claims",
      problem: "Only 3 of 4 gaps are complete.",
    })
    expect(
      run("CHK-06", after(cell("themes", "SYN-03", { verified: "No" })))
    ).toEqual({
      found: "3 of 4 themes, 4 of 4 gaps, 0 uncited claims",
      problem: "Not settled yet: SYN-03.",
    })
    expect(
      run("CHK-06", after(cell("gaps", "GAP-R02", { routed: "No" })))
    ).toEqual({
      found: "4 of 4 themes, 3 of 4 gaps, 0 uncited claims",
      problem: "Not settled yet: GAP-R02.",
    })
  })
})

describe("the limit Minimum evidence rows", () => {
  it("belongs to research, starts at 6, and takes whole numbers from 1 to 200", () => {
    const limit = limitsOfRoute("AC-RD").find(
      ({ key }) => key === "min_evidence_rows"
    )!

    expect(limit).toMatchObject({
      name: "Minimum evidence rows",
      rule: "at_least",
      startsOn: 6,
      isWhole: true,
      range: { from: 1, to: 200 },
    })
    expect(
      limitsOfRoute("AC-PD").some(({ key }) => key === "min_evidence_rows")
    ).toBe(false)

    const parse = (value: string) =>
      limitFieldsOf("min_evidence_rows").safeParse({
        value,
        reason: "Agreed in review.",
      })

    expect(parse("1").success).toBe(true)
    expect(parse("200").success).toBe(true)

    for (const wrong of ["0", "6.5", "201"]) {
      expect(parse(wrong).error?.issues[0]?.message).toBe(
        "Enter a whole number from 1 to 200."
      )
    }
  })

  it("drives leastRows on P3.3's evidence table", () => {
    const limits = { ...startingLimits, min_evidence_rows: 9 }

    expect(
      limitedRowProblems(
        EVIDENCE_AND_PRIOR_ART,
        SAMPLE[EVIDENCE_AND_PRIOR_ART],
        limits
      )
    ).toEqual([{ field: "evidence", message: "Add at least 9 rows." }])
    expect(
      limitedRowProblems(
        EVIDENCE_AND_PRIOR_ART,
        SAMPLE[EVIDENCE_AND_PRIOR_ART],
        startingLimits
      )
    ).toEqual([])
    expect(
      withLimitedRows(getTool(EVIDENCE_AND_PRIOR_ART)!, limits).fields.find(
        ({ key }) => key === "evidence"
      )
    ).toMatchObject({ leastRows: 9 })
  })
})
