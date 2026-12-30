import { describe, expect, it } from "vitest"

import type { JsonObject } from "@/db/schema"
import type { LimitsNow } from "@/lib/project-limits"
import { percentText } from "@/lib/process-steps"
import { timedLine } from "@/lib/timed-line"
import { CAPACITY_BASIS, TAKT_AND_TOC, TIME_STUDY } from "@/lib/tool-id"
import {
  sampleBasis,
  sampleStudy,
  sampleTaktAndToc,
} from "@/scripts/db/sample-capacity"
import {
  changedScreens,
  changesEverywhere,
  noteAt,
  rulesOn,
  savedAs,
  type CellChange,
  type SavedScreens,
} from "@/server/ai-check/testing-rules"
import { withStarts } from "@/server/limits/read-limits"

import { oeeWorkedOut } from "./gate"
import {
  IS_A_SYMPTOM,
  NOT_A_CONSTRAINT,
  OVER_TAKT_UNEXPLAINED,
} from "./takt-and-toc-ai"
import {
  FASTER_THAN_POSSIBLE,
  NO_BATCH_LOST,
  NO_SETUP_TIME,
  WEAKEST_STATION,
} from "./time-study-ai"
import { DOWNSTREAM_SYMPTOM, SECONDARY_CONSTRAINT } from "./toc-columns"

const sheet: SavedScreens = {
  [CAPACITY_BASIS]: savedAs(CAPACITY_BASIS, sampleBasis),
  [TIME_STUDY]: savedAs(TIME_STUDY, sampleStudy),
  [TAKT_AND_TOC]: savedAs(TAKT_AND_TOC, sampleTaktAndToc),
}

const changed = (...changes: CellChange[]) => changedScreens(sheet, changes)

const study = (records = sheet, limits: Partial<LimitsNow> = {}) =>
  rulesOn(TIME_STUDY, records, limits)

const toc = (records = sheet) => rulesOn(TAKT_AND_TOC, records)

const run = (id: string, cells: JsonObject): CellChange => [
  TIME_STUDY,
  "oee",
  id,
  cells,
]

const station = (id: string, cells: JsonObject): CellChange => [
  CAPACITY_BASIS,
  "stations",
  id,
  cells,
]

const finding = (id: string, cells: JsonObject): CellChange => [
  TAKT_AND_TOC,
  "findings",
  id,
  cells,
]

describe("P2.2 Time Study & OEE", () => {
  it("has the OEE of the five stations of the sheet", () => {
    expect(
      timedLine(sheet).stations.map(({ id, oee }) => [id, percentText(oee)])
    ).toEqual([
      ["WS-01", "30.7%"],
      ["WS-02", "36.0%"],
      ["WS-03", "44.0%"],
      ["WS-04", "27.4%"],
      ["WS-05", "43.6%"],
    ])
  })

  it("finds the lost batches and the weakest station of the sheet", () => {
    expect(study().warnings).toEqual([
      {
        kind: NO_BATCH_LOST,
        place: {
          type: "rowCell",
          field: "oee",
          rowId: "WS-04",
          column: "goodBatches",
        },
        key: "WS-04",
        sentence: "WS-04 lost no batch: 13 of 13 were good.",
      },
      {
        kind: WEAKEST_STATION,
        place: { type: "rowCell", field: "oee", rowId: "WS-04", column: "oee" },
        key: "WS-04",
        sentence:
          "WS-04 has the lowest OEE, 27.4%. The target is 65%. Its lowest part is performance, 31.7%.",
      },
    ])
  })

  it("warns of a setup of 0, only at a station that is timed", () => {
    const said = (...changes: CellChange[]) =>
      study(changed(...changes)).said(NO_SETUP_TIME)

    expect(said(station("WS-02", { setup: 0 }))).toEqual([
      "WS-02 has no setup time.",
    ])
    expect(said(station("WS-02", { setup: 0.1 }))).toEqual([])
    expect(said(station("WS-02", { setup: null }))).toEqual([])
    expect(
      said(station("WS-02", { setup: 0 }), [
        TIME_STUDY,
        "trials",
        "WS-02",
        { trial5: null },
      ])
    ).toEqual([])
  })

  it("warns of no lost batch only while all are good and some ran", () => {
    const one = study(changed(run("WS-04", { goodBatches: 12 })))

    expect(one.said(NO_BATCH_LOST)).toEqual([])
    expect(one.said(WEAKEST_STATION)).toEqual([
      "WS-04 has the lowest OEE, 25.3%. The target is 65%. Its lowest part is performance, 31.7%.",
    ])
    expect(
      study(changed(run("WS-04", { batchesRun: 0, goodBatches: 0 }))).said(
        NO_BATCH_LOST
      )
    ).toEqual([])
  })

  it("warns above a performance of 100%, as CHK-02 does", () => {
    // 13 batches in the 390 minutes it ran: 30 minutes each are 100%.
    const at = (ideal: number) => {
      const records = changed(run("WS-04", { ideal }))

      return {
        said: study(records).said(FASTER_THAN_POSSIBLE),
        problem: oeeWorkedOut.run({ records, limits: withStarts({}) }).problem,
      }
    }

    expect(at(29.9)).toEqual({ said: [], problem: undefined })
    expect(at(30)).toEqual({ said: [], problem: undefined })
    // One decimal would say 100.0%, which looks allowed.
    expect(at(30.01).said).toEqual([
      expect.stringMatching(/^WS-04 has a performance of 100\.03\d*%\.$/),
    ])
    expect(at(31.26)).toEqual({
      said: ["WS-04 has a performance of 104.2%."],
      problem: "Performance above 100%: WS-04.",
    })
  })

  it("names the weakest station only under the target, as CHK-02 does", () => {
    const { value } = timedLine(sheet).figures.lowestOee!

    const at = (target_oee: number) => {
      const limits = { target_oee }

      const isNoted = oeeWorkedOut
        .run({ records: sheet, limits: withStarts(limits) })
        .note?.startsWith("Lowest OEE is below")

      const { length } = study(sheet, limits).said(WEAKEST_STATION)

      expect(length === 1).toBe(isNoted ?? false)

      return length
    }

    expect(at(value - 0.01)).toBe(0)
    expect(at(value)).toBe(0)
    expect(at(value + 0.01)).toBe(1)
  })

  it("names the first of two equal ones, and none until each has an OEE", () => {
    const same = { loss: 60, ideal: 9.5, batchesRun: 13, goodBatches: 13 }

    expect(
      study(changed(run("WS-02", same))).warnings.filter(
        ({ kind }) => kind === WEAKEST_STATION
      )
    ).toEqual([expect.objectContaining({ key: "WS-02" })])
    expect(
      study(changed(run("WS-01", { ideal: null }))).said(WEAKEST_STATION)
    ).toEqual([])
  })

  it("sends the times, the OEE and the target, and no owner", () => {
    const rules = study(
      changed([
        TIME_STUDY,
        "limitations",
        "LIM-01",
        { owner: "Ama Konadu" },
      ])
    )

    expect(rules.text).toContain("27.4%")
    expect(rules.text).toContain("[Target OEE] 65%")
    expect(rules.text).toContain("Hammer-Mill Grating Unit")
    expect(rules.text).toContain("+/- 12% peel trim time swing")
    expect(rules.text).not.toMatch(/owner|Konadu/i)
    expect(rules.leftOf(changesEverywhere(rules))).toEqual([])
  })
})

describe("P2.3 Takt vs Cycle & TOC", () => {
  it("has nothing to say about the sheet", () => {
    expect(toc().warnings).toEqual([])
  })

  it("warns of a station over takt that no finding names", () => {
    const records = changed(
      finding("TOC-02", { station: "WS-02", classification: "Quick-Win Loss" })
    )

    expect(toc(records).warnings).toEqual([
      {
        kind: OVER_TAKT_UNEXPLAINED,
        place: {
          type: "rowCell",
          field: "takt",
          rowId: "WS-03",
          column: "status",
        },
        key: "WS-03",
        sentence:
          "WS-03 takes 35 min, above the takt of 25 min, and no finding names it.",
      },
    ])
  })

  it("counts the takt itself as within it, for both warnings", () => {
    // The mean of WS-02 is 14 min.
    const at = (downtime: number) =>
      toc(
        changed(
          station("WS-02", { setup: 0, downtime }),
          finding("TOC-04", { station: "WS-05" })
        )
      ).said(OVER_TAKT_UNEXPLAINED)

    expect(at(10.99)).toEqual([])
    expect(at(11)).toEqual([])
    expect(at(11.01)).toEqual([
      "WS-02 takes 25.01 min, above the takt of 25 min, and no finding names it.",
    ])

    const called = (downtime: number) =>
      toc(
        changed(
          station("WS-02", { setup: 0, downtime }),
          finding("TOC-04", { classification: SECONDARY_CONSTRAINT })
        )
      ).said(NOT_A_CONSTRAINT)

    expect(called(11)).toEqual([
      "TOC-04 calls WS-02 a secondary constraint. It takes 25 min, within the takt of 25 min.",
    ])
    expect(called(11.01)).toEqual([])
  })

  it("warns of a secondary constraint within takt, and of no other class", () => {
    const said = (classification: string) =>
      toc(changed(finding("TOC-03", { classification }))).said(NOT_A_CONSTRAINT)

    expect(said(SECONDARY_CONSTRAINT)).toEqual([
      "TOC-03 calls WS-04 a secondary constraint. It takes 14 min, within the takt of 25 min.",
    ])
    expect(said(DOWNSTREAM_SYMPTOM)).toEqual([])
    expect(said("Quick-Win Loss")).toEqual([])
  })

  describe("This is a symptom", () => {
    const at = ["findings", "TOC-03", "classification"] as const

    const constraint = changed(
      finding("TOC-03", { classification: SECONDARY_CONSTRAINT })
    )

    const left = (records: typeof sheet, quote: string) =>
      toc(records).leftOf([noteAt(IS_A_SYMPTOM, at, { quote })])

    it("is a note when the text names another station", () => {
      expect(
        left(constraint, "Grater is starved by upstream WS-03")
      ).toMatchObject([
        {
          kind: IS_A_SYMPTOM,
          mode: "note",
          rowId: "TOC-03",
          cells: {},
          reason: "The text says that another station causes this.",
        },
      ])
      expect(
        left(constraint, "Starved intermittently waiting on WS-03")
      ).toHaveLength(1)
    })

    it("is dropped on a finding that is a symptom already", () => {
      expect(left(sheet, "Grater is starved by upstream WS-03")).toEqual([])
    })

    it("is dropped when the quote names no station, or only its own", () => {
      expect(left(constraint, "Grater is starved by upstream")).toEqual([])

      const own = changed(
        finding("TOC-03", {
          classification: SECONDARY_CONSTRAINT,
          rootCause: "WS-04 stands still",
        })
      )

      expect(left(own, "WS-04 stands still")).toEqual([])
    })

    it("is dropped in any other cell", () => {
      expect(
        toc(constraint).leftOf([
          noteAt(IS_A_SYMPTOM, ["findings", "TOC-03", "phenomenon"], {
            quote: "Grater is starved by upstream WS-03",
          }),
        ])
      ).toEqual([])
    })
  })

  it("sends stations, times and findings, and no picture", () => {
    const rules = toc({
      ...sheet,
      [TAKT_AND_TOC]: {
        ...sheet[TAKT_AND_TOC],
        evidenceCanvas: "SECRET DRAWING",
      },
    })

    expect(rules.text).toContain("Heavy tuber pileup before trim tables")
    expect(rules.text).toContain("[Takt Time (min)] 25")
    expect(rules.text).toContain("Bottleneck (over takt)")
    expect(rules.text).toContain("Hydraulic Press Dewatering")
    expect(rules.text).toContain("36")
    expect(rules.text).not.toMatch(/SECRET|owner/i)
  })

  it("lets no answer change a cell", () => {
    const rules = toc(
      changed(finding("TOC-03", { classification: SECONDARY_CONSTRAINT }))
    )

    for (const each of rules.leftOf(changesEverywhere(rules))) {
      expect(each).toMatchObject({ mode: "note", cells: {} })
    }
  })
})
