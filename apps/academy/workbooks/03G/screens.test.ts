import type { JsonObject } from "@imhogen/engine/db/schema"
import {
  brokenIdPicks,
  brokenInheritedLinks,
} from "@imhogen/engine/tools/registry"
import { afterEach, describe, expect, it, vi } from "vitest"

import type { GateWork } from "@/lib/gate"
import { gateOf } from "@/lib/gates"
import { limitFieldsOf, limitsOfRoute } from "@/lib/project-limits"
import { PARAMS_AND_SAFETY, SCOPE_AND_TWI, SOP_RELEASE } from "@/lib/tool-id"
import { registeredTools } from "@/lib/tools"

import { withAdded, withoutRow, withRow } from "../03F/testing"
import { existingLine, newLine, release, scope, settings } from "./testing"

const CHECKS = ["CHK-01", "CHK-02", "CHK-03", "CHK-04", "CHK-05", "CHK-06"]

const run = (id: string, work: GateWork) =>
  gateOf("03G")
    .checks.find((check) => check.id === id)!
    .run(work)

const results = (work: GateWork) =>
  gateOf("03G").checks.map(({ id, run: check }) => {
    const { found, problem } = check(work)

    return [id, found, problem]
  })

const problemOf = (id: string, work: GateWork) => run(id, work).problem

const withLimits = (limits: Partial<GateWork["limits"]>): GateWork => {
  const work = newLine()

  return { ...work, limits: { ...work.limits, ...limits } }
}

const inScope = (table: string, place: number, cells: JsonObject) =>
  newLine({ scope: withRow(scope, table, place, cells) })

const inSettings = (table: string, place: number, cells: JsonObject) =>
  newLine({ settings: withRow(settings, table, place, cells) })

const inRelease = (table: string, place: number, cells: JsonObject) =>
  newLine({ release: withRow(release, table, place, cells) })

describe("the gate of 03G", () => {
  it("has its checks, none of which may still fail, its release rows and its signers", () => {
    const { checks, releases, signsFor } = gateOf("03G")

    expect(checks.map(({ id }) => id)).toEqual(CHECKS)
    expect(checks.some(({ mayStillFail }) => mayStillFail)).toBe(false)
    expect(checks.map(({ limits }) => limits)).toEqual([
      [],
      ["min_twi_steps"],
      [],
      [],
      ["min_walkthrough_reviews"],
      [],
    ])
    expect(
      releases.map(({ id, deliverable, owner }) => [id, deliverable, owner])
    ).toEqual([
      ["REL-01", "P7.1 SOP Scope & TWI Job Breakdown Pack", "DE"],
      ["REL-02", "P7.2 Controlled Operating Params & Tooling List", "DE"],
      ["REL-03", "P7.2 PPE & LOTO Isolation Matrix", "TE"],
      ["REL-04", "Visual SOP OPLs & LOTO Diagrams", "DE"],
      ["REL-05", "P7.3 Walkthrough Log & Controlled SOP Binder", "PL"],
    ])
    expect(signsFor).toEqual({
      DE: "TWI breakdown and operating parameters",
      TE: "PPE and lock-out verification",
      PL: "Operator walkthrough and release pack",
    })
  })

  it("passes the sample of a new line", () => {
    expect(results(newLine())).toEqual([
      ["CHK-01", "5 of 5", undefined],
      ["CHK-02", "10 of 10, 45 min", undefined],
      ["CHK-03", "11 of 11, P5 limits 8 of 8", undefined],
      ["CHK-04", "6 of 6", undefined],
      ["CHK-05", "4 of 4", undefined],
      ["CHK-06", "5 of 5", undefined],
    ])
  })

  it("passes the sheet's own answers on an existing line", () => {
    expect(results(existingLine())).toEqual([
      ["CHK-01", "5 of 5", undefined],
      ["CHK-02", "10 of 10, 45 min", undefined],
      ["CHK-03", "8 of 8", undefined],
      ["CHK-04", "6 of 6", undefined],
      ["CHK-05", "4 of 4", undefined],
      ["CHK-06", "5 of 5", undefined],
    ])
  })

  it("passes nothing of a phase nobody has started", () => {
    expect(
      results({ ...newLine(), records: {} }).map(([, , problem]) => problem)
    ).toEqual([
      "Only 0 of 5 SOPs are complete.",
      "Only 0 of 8 steps are complete.",
      "Only 0 of 8 parameters are complete.",
      "Only 0 of 6 safety checks are complete.",
      "Only 0 of 1 reviews are complete.",
      "Only 0 of 5 SOPs are complete.",
    ])
  })
})

describe("CHK-01", () => {
  it("names too few SOPs, then one that is not complete", () => {
    expect(problemOf("CHK-01", inScope("sops", 1, { skill: "" }))).toBe(
      "Only 4 of 5 SOPs are complete."
    )
    expect(
      problemOf(
        "CHK-01",
        newLine({ scope: withAdded(scope, "sops", { id: "SOP-06" }) })
      )
    ).toBe("Not complete: SOP-06.")
  })
})

describe("CHK-02", () => {
  it("follows the limit", () => {
    expect(problemOf("CHK-02", withLimits({ min_twi_steps: 12 }))).toBe(
      "Only 10 of 12 steps are complete."
    )
    expect(
      problemOf("CHK-02", withLimits({ min_twi_steps: 10 }))
    ).toBeUndefined()
  })

  it("names what is wrong, one thing at a time", () => {
    const both = withRow(
      withRow(scope, "steps", 2, { keyPoint: "" }),
      "steps",
      3,
      { visual: "No" }
    )

    expect(problemOf("CHK-02", newLine({ scope: both }))).toBe(
      "Not complete: TWI-03."
    )
    expect(problemOf("CHK-02", inScope("steps", 3, { visual: "No" }))).toBe(
      "No visual reference: TWI-04."
    )
    expect(
      problemOf(
        "CHK-02",
        newLine({
          scope: withRow(
            withRow(scope, "steps", 8, { sop: "SOP-04" }),
            "steps",
            9,
            { sop: "SOP-04" }
          ),
        })
      )
    ).toBe("No step for: SOP-05.")
  })
})

describe("CHK-03", () => {
  it("names a limit of P5 that no parameter uses", () => {
    const without = newLine({
      settings: withoutRow(settings, "parameters", 2),
    })

    expect(run("CHK-03", without)).toEqual({
      found: "10 of 10, P5 limits 7 of 8",
      problem: "Not used from P5: CTL-03.",
    })
  })

  it("names too few parameters, then one that is not complete", () => {
    expect(
      problemOf("CHK-03", inSettings("parameters", 8, { gauge: "" }))
    ).toBe("Not complete: PRM-09.")
    expect(
      problemOf(
        "CHK-03",
        newLine({ settings: { ...settings, parameters: [] } })
      )
    ).toBe("Only 0 of 8 parameters are complete.")
  })
})

describe("CHK-04", () => {
  it("names what is wrong, one thing at a time", () => {
    expect(problemOf("CHK-04", inSettings("safety", 2, { ppe: "" }))).toBe(
      "Only 5 of 6 safety checks are complete."
    )
    expect(
      problemOf(
        "CHK-04",
        newLine({ settings: withAdded(settings, "safety", { id: "SAF-07" }) })
      )
    ).toBe("Not complete: SAF-07.")
    expect(
      problemOf("CHK-04", inSettings("safety", 1, { verified: "No" }))
    ).toBe("Not verified: SAF-02.")
    expect(
      problemOf("CHK-04", inSettings("safety", 4, { sop: "SOP-03" }))
    ).toBe("No safety check for: SOP-04.")
  })
})

describe("CHK-05", () => {
  it("says what it needs, for one review and for more", () => {
    const { needed } = gateOf("03G").checks[4]!
    const { limits } = newLine()

    expect(needed(limits)).toBe("At least 1 review, each complete and closed")
    expect(needed({ ...limits, min_walkthrough_reviews: 3 })).toBe(
      "At least 3 reviews, each complete and closed"
    )
  })

  it("follows the limit, then names what is wrong", () => {
    expect(
      problemOf("CHK-05", withLimits({ min_walkthrough_reviews: 5 }))
    ).toBe("Only 4 of 5 reviews are complete.")
    expect(
      problemOf("CHK-05", inRelease("corrections", 0, { owner: "" }))
    ).toBe("Not complete: REV-01.")
    expect(
      problemOf("CHK-05", inRelease("corrections", 1, { status: "Open" }))
    ).toBe("Still open: REV-02.")
  })

  it("takes no date in the future", () => {
    expect(
      problemOf("CHK-05", inRelease("corrections", 0, { date: "2999-01-01" }))
    ).toBe("Not complete: REV-01.")
  })
})

describe("CHK-06", () => {
  it("names what is wrong, one thing at a time", () => {
    expect(problemOf("CHK-06", inRelease("release", 1, { title: "" }))).toBe(
      "Not complete: SOP-02."
    )
    // Whether or not somebody marked it issued.
    expect(
      problemOf("CHK-06", inSettings("safety", 3, { verified: "No" }))
    ).toBe("PPE and lock-out not verified: SOP-03.")
    expect(problemOf("CHK-06", inScope("steps", 3, { visual: "No" }))).toBe(
      "No visuals: SOP-03."
    )
    expect(run("CHK-06", inRelease("release", 2, { issued: "No" }))).toEqual({
      found: "4 of 5",
      problem: "Not issued: SOP-03.",
    })
  })

  it("does not pass with an open correction of an issued SOP", () => {
    expect(
      run("CHK-06", inRelease("corrections", 1, { status: "Open" }))
    ).toEqual({ found: "4 of 5", problem: "Not complete: SOP-03." })
  })

  it("goes by the SOPs of P7.1 as they are now, not the saved rows", () => {
    expect(
      problemOf(
        "CHK-06",
        newLine({
          scope: withAdded(scope, "sops", { id: "SOP-06", name: "Store" }),
        })
      )
    ).toBe("Not complete: SOP-06.")

    const { found } = run(
      "CHK-06",
      newLine({ scope: withoutRow(scope, "sops", 4) })
    )

    expect(found).toBe("4 of 4")
  })
})

describe("the limits of 03G", () => {
  it.each(["min_twi_steps", "min_walkthrough_reviews"] as const)(
    "%s is on both process routes only, and takes whole numbers from 1 to 50",
    (limit) => {
      const has = (track: Parameters<typeof limitsOfRoute>[0]) =>
        limitsOfRoute(track).some(({ key }) => key === limit)

      expect(
        (["AC-PR-A", "AC-PR-B", "AC-PD", "AC-RD"] as const).map(has)
      ).toEqual([true, true, false, false])

      const takes = (value: string) =>
        limitFieldsOf(limit).safeParse({ value, reason: "Agreed" }).success

      expect(["1", "50", "0", "51", "2.5"].map(takes)).toEqual([
        true,
        true,
        false,
        false,
        false,
      ])
    }
  )
})

describe("the definitions", () => {
  it("lead to tables that exist", () => {
    expect(brokenIdPicks(registeredTools)).toEqual([])
    expect(brokenInheritedLinks(registeredTools)).toEqual([])
  })
})

describe("in production", () => {
  afterEach(() => {
    vi.unstubAllEnvs()
    vi.resetModules()
  })

  it("has the three screens, six checks and five release rows", async () => {
    vi.stubEnv("NODE_ENV", "production")
    vi.resetModules()

    const screens = [SCOPE_AND_TWI, PARAMS_AND_SAFETY, SOP_RELEASE]
    const { allTools } = await import("@/workbooks")
    const { workbookTools } = await import("@/server/workbook-tools")
    const gates = await import("@/lib/gates")

    expect(
      allTools.map(({ id }) => id).filter((id) => id.startsWith("03G-"))
    ).toEqual(screens)
    expect(workbookTools["03G"]).toEqual(screens)
    expect(gates.gateOf("03G").checks.map(({ id }) => id)).toEqual(CHECKS)
    expect(gates.gateOf("03G").releases).toHaveLength(5)
  })
})
