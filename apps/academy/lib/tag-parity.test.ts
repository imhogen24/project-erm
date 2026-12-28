import "@/lib/tools"

import type { JsonObject } from "@imhogen/engine/db/schema"
import { describe, expect, it } from "vitest"

import { startingLimits, type LimitsNow } from "@/lib/project-limits"
import { tableOf } from "@/lib/gate"
import {
  BEING_CHANGED,
  CHANGE_TO_CHECK,
  FAIL,
  NONE,
  PARITY_NOT_VERIFIED,
  PASS,
  PENDING,
  REPAIR_LINK_FIRST,
  SAY_WHAT_MUST_BE_DONE,
  VERIFIED,
} from "@/lib/phase-audit"
import {
  approvedFiguresIn,
  passingTagAnswers,
  phaseIndexOf,
  tagAuditsOf,
  tagParityApprovedScreens,
  tagParityChecks,
  tagParityProblems,
  tagParityUses,
  tagParityValues,
} from "@/lib/tag-parity"
import {
  CAPACITY_BASIS,
  CONTROL_LIMITS,
  DES_SIMULATION,
  DESIGN_BASIS,
  ENERGY_BALANCE,
  EQUIPMENT_SCHEDULE,
  HAZOP_MATRIX,
  INSTRUMENT_PID,
  MASS_BALANCE,
  PARAMS_AND_SAFETY,
  PROCESS_SEQUENCE,
  SAFETY_CLOSURE,
  SCOPE_AND_TWI,
  SOP_RELEASE,
  SPACE_SLP,
  TAG_PARITY,
} from "@/lib/tool-id"
import { AUDITS, NOT_NEEDED, TAGS_AGREE } from "@/workbooks/03H/tag-tables"
import {
  changed,
  existingLine,
  newLine,
  without,
  withPhase,
  withRows,
  type Approved,
} from "@/workbooks/03H/testing"

const line = newLine()

const existing = existingLine()

const audit = (work: Approved | undefined, id: string, values?: JsonObject) => {
  const found = tagAuditsOf(values, work).find((each) => each.id === id)!

  if (!found.isNeeded) {
    throw new Error(`${id} is not needed`)
  }

  return found
}

const broken = (work: Approved, id: string) => audit(work, id).brokenLinks

const open = (work: Approved, id: string) => audit(work, id).openPoints

const answers = (
  id: string,
  cells: JsonObject,
  work: Approved = line
): JsonObject => ({
  audits: tableOf(passingTagAnswers(work), "audits").map((row) =>
    row.id === id ? { ...row, ...cells } : row
  ),
})

const withLimits = (
  work: Approved,
  workbook: Parameters<typeof withPhase>[1],
  limits: Partial<LimitsNow>
) =>
  withPhase(work, workbook, {
    limits: {
      ...(work.phases.find((phase) => phase.workbook === workbook)?.limits ??
        startingLimits),
      ...limits,
    },
  })

describe("the samples", () => {
  it("have no broken link on a new line, and the open points the team must explain", () => {
    for (const { row } of AUDITS) {
      expect([row.id, broken(line, row.id)]).toEqual([row.id, NONE])
    }

    expect(open(line, "QA-01")).toBe(NONE)
    expect(open(line, "QA-02")).toBe(NONE)
    expect(open(line, "QA-03")).toBe("No instrument on: EQ-04, EQ-06, EQ-08.")
    expect(open(line, "QA-04")).toBe(
      "No hazard names: EQ-04, EQ-06, EQ-08, EQ-10."
    )
    expect(audit(line, "QA-05").openPointIds).toEqual([
      "HAZ-06",
      "P-101",
      "V-101",
      "V-302",
      "PSV-301",
      "CAL-01",
    ])
  })

  it("need only QA-05 on an existing line, which has no P5 to compare", () => {
    expect(
      tagAuditsOf(undefined, existing).map(({ id, isNeeded }) => [id, isNeeded])
    ).toEqual([
      ["QA-01", false],
      ["QA-02", false],
      ["QA-03", false],
      ["QA-04", false],
      ["QA-05", true],
    ])
    expect(broken(existing, "QA-05")).toBe(NONE)
    expect(open(existing, "QA-05")).toBe(
      "Differs from the approved figure: CAL-01."
    )
  })
})

describe("the phase index", () => {
  const statuses = (work: Approved | undefined) =>
    phaseIndexOf(work).map(({ status }) => status)

  it("says which phases the route needs, with their versions", () => {
    expect(statuses(line)).toEqual([
      NOT_NEEDED,
      NOT_NEEDED,
      VERIFIED,
      VERIFIED,
      VERIFIED,
      VERIFIED,
      VERIFIED,
    ])
    expect(phaseIndexOf(line).map(({ version }) => version)).toEqual(
      "--11111".split("")
    )
    expect(statuses(existing)).toEqual([
      VERIFIED,
      VERIFIED,
      NOT_NEEDED,
      NOT_NEEDED,
      NOT_NEEDED,
      VERIFIED,
      VERIFIED,
    ])
  })

  it("counts only Verified", () => {
    const work = withPhase(withPhase(line, "03D", { state: "open" }), "03E", {
      hasOpenMark: true,
      version: 2,
    })

    expect(statuses(work).slice(3, 5)).toEqual([BEING_CHANGED, CHANGE_TO_CHECK])
    expect(tagParityValues({}, { approvedWork: work })).toMatchObject({
      phasesVerified: "3 of 5",
      phasesNotNeeded: "2",
      parity: PARITY_NOT_VERIFIED,
    })
    expect(
      tagParityChecks[0]!.run({
        records: {},
        limits: startingLimits,
        approvedWork: work,
      })
    ).toEqual({ found: "3 of 5", problem: "Not verified: P4, P5." })
  })
})

describe("a broken link of a new line", () => {
  const kinds: [string, string, Approved, string | RegExp][] = [
    [
      "a mass balance that does not close (CHK-03)",
      "QA-01",
      withRows(line, MASS_BALANCE, "streams", (rows) => rows.slice(1)),
      /^The plant does not balance: dry solids has no input\./,
    ],
    [
      "streams that miss the design basis (CHK-04)",
      "QA-01",
      withRows(line, DESIGN_BASIS, "designBasis", (rows) =>
        rows.map((row, index) => (index === 0 ? { ...row, value: 2000 } : row))
      ),
      /2,000/,
    ],
    [
      "an energy balance that is not complete (CHK-05)",
      "QA-01",
      withRows(line, ENERGY_BALANCE, "energyBalances", () => []),
      /Not complete: UOP-01/,
    ],
    [
      "a machine on a unit operation that is gone",
      "QA-02",
      withRows(line, DESIGN_BASIS, "unitOperations", without("UOP-02")),
      "Gone: UOP-02, named by EQ-02.",
    ],
    [
      "a unit operation without a machine",
      "QA-02",
      withRows(line, DESIGN_BASIS, "unitOperations", (rows) => [
        ...rows,
        { ...rows[0]!, id: "UOP-06" },
      ]),
      "No machine for: UOP-06.",
    ],
    [
      "more power than the site has (CHK-05)",
      "QA-02",
      withLimits(line, "03D", { site_power_supply: 10 }),
      /over the site power supply\.$/,
    ],
    [
      "more water than the site has (CHK-06)",
      "QA-02",
      withLimits(line, "03D", { site_water_supply: 0.1 }),
      /over the site water supply\.$/,
    ],
    [
      "a limit, an instrument and a P&ID on a machine that is gone",
      "QA-03",
      withRows(line, EQUIPMENT_SCHEDULE, "equipment", without("EQ-02")),
      /^Gone: EQ-02, named by CTL-02, EQ-02, named by INS-\d+, EQ-02, named by PID-01\.$/,
    ],
    [
      "a machine on no P&ID",
      "QA-03",
      withRows(line, EQUIPMENT_SCHEDULE, "equipment", (rows) => [
        ...rows,
        { ...rows[0]!, id: "EQ-11" },
      ]),
      "On no P&ID: EQ-11.",
    ],
    [
      "a tag on no sheet (CHK-05)",
      "QA-03",
      withRows(
        line,
        INSTRUMENT_PID,
        "sheets",
        changed("PID-01", { tags: "PT-101" })
      ),
      /IT-201/,
    ],
    [
      "too few spare channels (CHK-06)",
      "QA-03",
      withLimits(line, "03E", { spare_plc_channels: 100 }),
      /channels|spare/i,
    ],
    [
      "a hazard and a safety layer on a machine that is gone",
      "QA-04",
      withRows(line, EQUIPMENT_SCHEDULE, "equipment", without("EQ-09")),
      /^Gone: EQ-09, named by HAZ-06, EQ-09, named by SIS-\d+\.$/,
    ],
    [
      "a hazard that is not closed (CHK-07)",
      "QA-04",
      withRows(
        line,
        HAZOP_MATRIX,
        "hazards",
        changed("HAZ-01", { status: "" })
      ),
      /HAZ-01/,
    ],
    [
      "a safety layer that is not verified (CHK-08)",
      "QA-04",
      withRows(
        line,
        SAFETY_CLOSURE,
        "layers",
        changed("SIS-01", { status: "" })
      ),
      /SIS-01/,
    ],
    [
      "an SOP on a machine that is gone",
      "QA-05",
      withRows(line, EQUIPMENT_SCHEDULE, "equipment", without("EQ-04")),
      "Gone: EQ-04, named by SOP-03.",
    ],
    [
      "cross-traffic in the layout (CHK-02 of P6)",
      "QA-05",
      withRows(
        line,
        SPACE_SLP,
        "pairs",
        changed("SLP-05", { crossTraffic: "Yes" })
      ),
      /SLP-05/,
    ],
    [
      "a simulation that is off (CHK-05 of P6)",
      "QA-05",
      withRows(line, DES_SIMULATION, "calibration", (rows) =>
        rows.map((row, index) => (index === 3 ? { ...row, simulated: 1 } : row))
      ),
      /More than 5% off: CAL-04/,
    ],
    [
      "a safety row that is not verified (CHK-04 of P7)",
      "QA-05",
      withRows(
        line,
        PARAMS_AND_SAFETY,
        "safety",
        changed("SAF-02", { verified: "No" })
      ),
      "Not verified: SAF-02.",
    ],
    [
      "a parameter on a limit that is gone",
      "QA-05",
      withRows(line, CONTROL_LIMITS, "variables", without("CTL-05")),
      "Gone: CTL-05, named by PRM-05.",
    ],
    [
      "a parameter on an instrument that is gone",
      "QA-05",
      withRows(line, INSTRUMENT_PID, "instruments", (rows) =>
        rows.filter(({ tag }) => tag !== "IT-201")
      ),
      "Gone: IT-201, named by PRM-02.",
    ],
    [
      "a limit no parameter uses",
      "QA-05",
      withRows(line, CONTROL_LIMITS, "variables", (rows) => [
        ...rows,
        { ...rows[0]!, id: "CTL-09" },
      ]),
      "No parameter for: CTL-09.",
    ],
    [
      "a safety row on a hazard that is gone",
      "QA-05",
      withRows(line, HAZOP_MATRIX, "hazards", without("HAZ-08")),
      "Gone: HAZ-08, named by SAF-06.",
    ],
  ]

  it.each(kinds)("is %s, in %s", (_, id, work, says) => {
    const found = audit(work, id, answers(id, {}))

    expect(found.brokenLinks).toMatch(says)
    expect(found.brokenCount).toBeGreaterThan(0)
    expect(found.result).toBe(FAIL)
  })

  it("is no tag typed in small letters in P5.2 and picked so in P7.2", () => {
    const typed = withRows(
      withRows(line, INSTRUMENT_PID, "instruments", (rows) =>
        rows.map((row) =>
          row.tag === "IT-201" ? { ...row, tag: "it-201" } : row
        )
      ),
      PARAMS_AND_SAFETY,
      "parameters",
      changed("PRM-02", { instruments: "it-201" })
    )

    expect(broken(typed, "QA-05")).toBe(NONE)
    // The same pick of an instrument that was removed is still one.
    expect(
      broken(
        withRows(typed, INSTRUMENT_PID, "instruments", (rows) =>
          rows.filter(({ tag }) => tag !== "it-201")
        ),
        "QA-05"
      )
    ).toBe("Gone: IT-201, named by PRM-02.")
  })

  it.each([
    ["unit", { unit: "K" }, true],
    ["target", { target: 141 }, true],
    ["low alarm", { lowAlarm: 129 }, true],
    ["high alarm", { highAlarm: 151 }, true],
    ["low trip", { lowTrip: 1 }, false],
    ["high trip", { highTrip: 999 }, false],
    ["action", { action: "Another" }, false],
    ["target, in the seventh decimal", { target: 140.00000001 }, false],
  ])("is a limit whose %s changed since P7 took it", (_, cells, isBroken) => {
    const work = withRows(
      line,
      CONTROL_LIMITS,
      "variables",
      changed("CTL-05", cells)
    )

    expect(broken(work, "QA-05")).toBe(
      isBroken ? "Changed since: CTL-05." : NONE
    )
  })

  it("names five at most and counts every one", () => {
    const work = withRows(line, EQUIPMENT_SCHEDULE, "equipment", () => [
      { id: "EQ-99" },
    ])

    expect(broken(work, "QA-05")).toMatch(
      /^Gone: (EQ-\d+, named by SOP-\d+(, )?){5} and 5 more\./
    )
    expect(audit(work, "QA-05").brokenCount).toBe(10)
  })
})

describe("an open point", () => {
  const kinds: [string, string, Approved, string][] = [
    [
      "a machine in no SOP",
      "QA-05",
      withRows(
        line,
        SCOPE_AND_TWI,
        "sops",
        changed("SOP-02", { machines: "" })
      ),
      "In no SOP: EQ-02.",
    ],
    [
      "a high hazard no safety row names",
      "QA-05",
      withRows(
        line,
        PARAMS_AND_SAFETY,
        "safety",
        changed("SAF-03", { hazards: "HAZ-01" })
      ),
      "No safety check for: HAZ-03, HAZ-06.",
    ],
    [
      "a tag of a step and a safety row that the index does not have",
      "QA-05",
      withRows(
        line,
        SCOPE_AND_TWI,
        "steps",
        changed("TWI-02", { reason: "See V-101 and TT-701" })
      ),
      "V-101, named by TWI-02 and SAF-01",
    ],
    [
      "a station in no SOP of an existing line",
      "QA-05",
      withRows(
        existing,
        SCOPE_AND_TWI,
        "sops",
        changed("SOP-02", { machines: "" })
      ),
      "In no SOP: WS-02.",
    ],
  ]

  it.each(kinds)("is %s", (_, id, work, says) => {
    expect(open(work, id)).toContain(says)
    expect(broken(work, id)).toBe(NONE)
  })

  it("is no hazard with an initial risk below 10", () => {
    const work = withRows(
      line,
      HAZOP_MATRIX,
      "hazards",
      changed("HAZ-06", { initS: 3, initL: 3 })
    )

    expect(open(work, "QA-05")).not.toContain("HAZ-06")
    expect(
      open(
        withRows(
          line,
          HAZOP_MATRIX,
          "hazards",
          changed("HAZ-06", { initS: 5, initL: 2 })
        ),
        "QA-05"
      )
    ).toContain("HAZ-06")
  })

  it("is never read from a correction, which is history", () => {
    const work = withRows(line, SOP_RELEASE, "corrections", (rows) =>
      rows.map((row) => ({ ...row, action: "Added ZZ-999" }))
    )

    expect(open(work, "QA-05")).toBe(open(line, "QA-05"))
  })

  it("names every machine without an instrument, also more than five", () => {
    const work = withRows(line, INSTRUMENT_PID, "instruments", () => [])

    expect(audit(work, "QA-03").openPoints).toBe(
      `No instrument on: ${Array.from({ length: 10 }, (_, index) => `EQ-${String(index + 1).padStart(2, "0")}`).join(", ")}.`
    )
  })
})

describe("a station of an existing line that is gone", () => {
  it("is a broken link", () => {
    expect(
      broken(
        withRows(existing, CAPACITY_BASIS, "stations", without("WS-02")),
        "QA-05"
      )
    ).toBe("Gone: WS-02, named by SOP-02.")
  })
})

describe("the approved figures", () => {
  const baselines = (work: Approved, ...values: (number | string)[]) =>
    withRows(work, DES_SIMULATION, "calibration", (rows) =>
      rows.map((row, index) => ({
        ...row,
        baseline: values[index] ?? row.baseline!,
        simulated: values[index] ?? row.simulated!,
      }))
    )

  it("are the raw feed rate of P3 on a new line, and P1 and P2 on an existing one", () => {
    expect(approvedFiguresIn(line)).toEqual({ "CAL-01": 1000 })

    const figures = approvedFiguresIn(existing)

    expect(figures["CAL-01"]).toBeCloseTo(533.33, 2)
    expect(figures["CAL-02"]).toBe(48)
    expect(figures["CAL-04"]).toBe(271.5)
  })

  it("differ from a baseline only above the limit kept with P6", () => {
    // 14% off, then exactly 5%, then just over it.
    expect(audit(baselines(line, 860), "QA-05").openPointIds).toContain(
      "CAL-01"
    )
    expect(audit(baselines(line, 950), "QA-05").openPointIds).not.toContain(
      "CAL-01"
    )
    expect(audit(baselines(line, 949), "QA-05").openPointIds).toContain(
      "CAL-01"
    )
    expect(
      audit(
        withLimits(baselines(line, 950), "03F", { simulation_error_limit: 2 }),
        "QA-05"
      ).openPointIds
    ).toContain("CAL-01")
  })

  it("compare each of the three of an existing line, and none that is missing", () => {
    const off = baselines(existing, 533, 60, 9, 400)

    expect(audit(off, "QA-05").openPointIds).toEqual(["CAL-02", "CAL-04"])
    expect(
      audit(
        withRows(off, PROCESS_SEQUENCE, "steps", () => []),
        "QA-05"
      ).openPointIds
    ).toEqual(["CAL-02"])
    expect(audit(baselines(existing, "", ""), "QA-05").openPointIds).toEqual([])
  })
})

describe("the result of an audit", () => {
  const goneMachine = withRows(
    line,
    EQUIPMENT_SCHEDULE,
    "equipment",
    without("EQ-02")
  )

  it.each([
    ["a broken link", goneMachine, PASS, "EQ-04, EQ-06, EQ-08", FAIL],
    ["Fail", line, FAIL, "Repair it", FAIL],
    ["Pending", line, PENDING, "EQ-04, EQ-06, EQ-08", PENDING],
    ["nothing picked", line, "", "EQ-04, EQ-06, EQ-08", PENDING],
    ["one of the open points named", line, PASS, "EQ-04", PENDING],
    ["all of them named", line, PASS, "EQ-04, EQ-06 and EQ-08", PASS],
    ["a longer ID named", line, PASS, "EQ-04, EQ-06 and EQ-081", PENDING],
  ])("with %s", (_, work, check, explanation, result) => {
    expect(
      audit(work, "QA-03", answers("QA-03", { check, explanation })).result
    ).toBe(result)
  })

  it("is Pass with nothing open and nothing said", () => {
    expect(
      audit(line, "QA-01", answers("QA-01", { explanation: "" })).result
    ).toBe(PASS)
  })
})

describe("a wrong answer", () => {
  const problems = (cells: JsonObject, work: Approved = line) =>
    tagParityProblems(answers("QA-03", cells), { approvedWork: work })

  it("is Pass on a broken link", () => {
    expect(
      problems(
        {},
        withRows(
          line,
          INSTRUMENT_PID,
          "sheets",
          changed("PID-01", { machines: "EQ-01, EQ-02, EQ-03, EQ-99" })
        )
      )
    ).toEqual([
      { field: "audits", row: 2, column: "check", message: REPAIR_LINK_FIRST },
    ])
  })

  it("is Pass without a word on each open point", () => {
    expect(problems({ explanation: "EQ-06 and EQ-08 only turn." })).toEqual([
      {
        field: "audits",
        row: 2,
        column: "explanation",
        message: "Say something about each open point by its ID: EQ-04.",
      },
    ])
  })

  it("is Fail without what must be done", () => {
    expect(problems({ check: FAIL, explanation: "" })).toEqual([
      {
        field: "audits",
        row: 2,
        column: "explanation",
        message: SAY_WHAT_MUST_BE_DONE,
      },
    ])
    expect(problems({ check: FAIL, explanation: "Add it to PID-02" })).toEqual(
      []
    )
    expect(problems({ check: PENDING, explanation: "" })).toEqual([])
  })

  it("is nothing in a row the route does not need", () => {
    const sent = {
      audits: AUDITS.map(({ row }) => ({ ...row, check: FAIL })),
    }

    expect(tagParityProblems(sent, { approvedWork: existing })).toEqual([
      expect.objectContaining({ row: 4, message: SAY_WHAT_MUST_BE_DONE }),
    ])
  })
})

describe("the totals and the two checks", () => {
  const checksOf = (work: Approved | undefined, values: JsonObject) =>
    tagParityChecks.map(({ run }) =>
      run({
        records: { [TAG_PARITY]: values },
        limits: startingLimits,
        approvedWork: work,
      })
    )

  it.each([
    ["a new line", line, "5 of 5", "2", "5 of 5"],
    ["an existing line", existing, "4 of 4", "3", "1 of 1"],
  ])("pass on %s", (_, work, phases, others, audits) => {
    const values = passingTagAnswers(work)

    expect(tagParityProblems(values, { approvedWork: work })).toEqual([])
    expect(tagParityValues(values, { approvedWork: work })).toMatchObject({
      phasesVerified: phases,
      phasesNotNeeded: others,
      auditsPassed: audits,
      brokenLinksCount: "0",
      parity: TAGS_AGREE,
    })
    expect(checksOf(work, values)).toEqual([
      { found: phases },
      { found: audits },
    ])
  })

  it("name the audits that do not pass", () => {
    expect(checksOf(line, answers("QA-05", { check: PENDING }))[1]).toEqual({
      found: "4 of 5",
      problem: "Not passed: QA-05.",
    })
    expect(checksOf(existing, {})[1]).toEqual({
      found: "0 of 1",
      problem: "Not passed: QA-05.",
    })
  })

  it.each([undefined, { phases: [], records: {} }])(
    "both fail when no approved work can be read",
    (work) => {
      const values = passingTagAnswers(line)

      expect(checksOf(work, values).map(({ found }) => found)).toEqual([
        "0 of 7",
        "0 of 5",
      ])
      expect(tagParityValues(values, { approvedWork: work }).parity).toBe(
        PARITY_NOT_VERIFIED
      )
    }
  )

  it("say in the rows that are not needed that they are not", () => {
    const { audits } = tagParityValues({}, { approvedWork: existing })

    expect(tableOf({ audits: audits! }, "audits")[0]).toEqual({
      needed: NOT_NEEDED,
      brokenLinks: "-",
      openPoints: "-",
      result: NOT_NEEDED,
    })
  })
})

describe("what marks P8 when it changes", () => {
  // Every field of the approved work that is read, as the functions read it.
  const readOf = (work: Approved) => {
    const read = new Set<string>()

    const records = Object.fromEntries(
      Object.entries(work.records).map(([toolId, payload = {}]) => {
        const watched: JsonObject = {}

        for (const [key, value] of Object.entries(payload)) {
          Object.defineProperty(watched, key, {
            enumerable: true,
            get: () => {
              read.add(`${toolId} ${key}`)

              return value
            },
          })
        }

        return [toolId, watched]
      })
    )

    tagParityValues({}, { approvedWork: { ...work, records } })

    return [...read]
  }

  it("is every field these functions read, but the copies of P4, P5 and P7", () => {
    // What a screen holds of an earlier one follows from that one.
    const copies = [
      `${EQUIPMENT_SCHEDULE} units`,
      `${INSTRUMENT_PID} machines`,
      `${PARAMS_AND_SAFETY} variables`,
      `${PARAMS_AND_SAFETY} instruments`,
      `${PARAMS_AND_SAFETY} hazards`,
    ]

    const listed = tagParityUses.map(({ tool, field }) => `${tool} ${field}`)

    const read = new Set([...readOf(line), ...readOf(existing)])

    expect(
      [...read]
        // The highest number given is no answer.
        .filter((each) => !copies.includes(each) && !/ last[A-Z]/.test(each))
        .toSorted()
    ).toEqual(listed.toSorted())
    expect(
      [...new Set(tagParityUses.map(({ tool }) => tool))].toSorted()
    ).toEqual(tagParityApprovedScreens.toSorted())
  })
})
