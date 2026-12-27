import type { JsonObject } from "@imhogen/engine/db/schema"
import { withGivenIds } from "@imhogen/engine/records/kept-ids"
import { validateRecord } from "@imhogen/engine/records/validate"
import { getTool } from "@imhogen/engine/tools/registry"
import { afterEach, describe, expect, it, vi } from "vitest"
import { z } from "zod"

import "@/lib/tools"

import { GEMBA_AND_ISSUES, SCOPE_AND_SIPOC } from "@/lib/tool-id"
import { sampleGemba, sampleScope } from "@/scripts/db/seed-process"

import { unfinishedGate } from "./gate"

const noLimits = {
  budget_cap: null,
  max_dry_mass: null,
  min_safety_factor: null,
  min_problems: null,
  min_stakeholders: null,
  min_research_questions: null,
}

const rowsOf = z.array(z.record(z.string(), z.json()))

const FILE = "file:00000000-0000-4000-8000-000000000001"

const drawn = { scene: FILE, image: FILE }

const samples: [string, JsonObject, string][] = [
  [
    SCOPE_AND_SIPOC,
    { ...sampleScope, boundaryDiagram: drawn },
    "boundaryDiagram",
  ],
  [
    GEMBA_AND_ISSUES,
    { ...sampleGemba, evidencePhotos: drawn },
    "evidencePhotos",
  ],
]

const problems = (toolId: string, payload: JsonObject, forSubmit = true) => {
  const checked = validateRecord(toolId, payload, { forSubmit })

  return checked.ok ? [] : checked.errors
}

const without = (values: JsonObject, left: string): JsonObject =>
  Object.fromEntries(Object.entries(values).filter(([key]) => key !== left))

const withRows = (
  payload: JsonObject,
  table: string,
  change: (rows: JsonObject[]) => JsonObject[]
): JsonObject => ({ ...payload, [table]: change(rowsOf.parse(payload[table])) })

const tablesOf = (id: string) =>
  getTool(id)!.fields.flatMap((field) => (field.type === "table" ? field : []))

describe("the two screens", () => {
  it.each(samples)("%s takes the sheet's sample as complete", (id, sample) => {
    expect(problems(id, sample)).toEqual([])
  })

  it.each(samples)("%s needs its canvas", (id, sample, canvas) => {
    const rest = without(sample, canvas)

    expect(problems(id, rest)).toEqual([
      expect.objectContaining({ field: canvas }),
    ])
    // A draft may be saved without it.
    expect(problems(id, rest, false)).toEqual([])
  })

  it.each(samples)("%s needs every typed cell but the notes", (id, sample) => {
    for (const table of tablesOf(id)) {
      for (const column of table.columns) {
        if (column.numbered || table.fixedRows?.[0]?.[column.key]) {
          continue
        }

        const emptied = withRows(sample, table.key, (rows) =>
          rows.with(0, { ...rows[0], [column.key]: "" })
        )

        expect(problems(id, emptied), `${table.key} ${column.key}`).toEqual(
          column.key === "notes"
            ? []
            : [
                expect.objectContaining({
                  field: table.key,
                  row: 0,
                  column: column.key,
                }),
              ]
        )

        // The form leaves an empty cell out.
        const draft = withRows(sample, table.key, (rows) =>
          rows.with(0, without(rows[0]!, column.key))
        )

        expect(problems(id, draft, false)).toEqual([])
      }
    }
  })

  it.each([
    [SCOPE_AND_SIPOC, "stakeholders", 5],
    [SCOPE_AND_SIPOC, "sipoc", 5],
    [GEMBA_AND_ISSUES, "observations", 3],
    [GEMBA_AND_ISSUES, "issues", 3],
  ])("%s opens the %s on %i rows and needs them", (id, key, least) => {
    const sample = samples.find(([of]) => of === id)![1]
    const table = tablesOf(id).find((each) => each.key === key)!

    expect(table.startsWithRow).toBe(least)
    expect(
      problems(
        id,
        withRows(sample, key, (rows) => rows.slice(0, least))
      )
    ).toEqual([])
    expect(
      problems(
        id,
        withRows(sample, key, (rows) => rows.slice(0, least - 1))
      )
    ).toEqual([{ field: key, message: `Add at least ${least} rows.` }])
  })

  it("take no date in the future", () => {
    const ahead = withRows(samples[1]![1], "observations", (rows) =>
      rows.with(1, { ...rows[1], date: "2999-01-01" })
    )

    expect(problems(GEMBA_AND_ISSUES, ahead)).toEqual([
      {
        field: "observations",
        row: 1,
        column: "date",
        message: "The date can't be in the future",
      },
    ])
  })
})

describe("the four boundaries", () => {
  const [id, sample] = samples[0]!

  it("take no other row and no other fixed text", () => {
    expect(
      problems(
        id,
        withRows(sample, "boundaries", (rows) => [...rows, rows[0]!]),
        false
      )
    ).not.toEqual([])

    for (const key of ["id", "parameter", "source"]) {
      expect(
        problems(
          id,
          withRows(sample, "boundaries", (rows) =>
            rows.with(0, { ...rows[0], [key]: "Other" })
          ),
          false
        ),
        key
      ).not.toEqual([])
    }
  })

  it("are verified by students only, each named in full", () => {
    const verifiedBy = tablesOf(id)[0]!.columns.find(
      ({ key }) => key === "verifiedBy"
    )!

    expect(verifiedBy).toMatchObject({
      multiple: true,
      options: ["PL", "DE", "AN", "CA", "TE"],
      optionNames: {
        PL: "PL Project Lead",
        TE: "TE Prototype & Test Engineer",
      },
    })
  })
})

describe("the IDs", () => {
  it("stay when OBS-02 is removed, and a new row is OBS-06", () => {
    const saved = withGivenIds(GEMBA_AND_ISSUES, undefined, sampleGemba)

    const next = withGivenIds(
      GEMBA_AND_ISSUES,
      saved,
      withRows(saved, "observations", (rows) => [
        ...rows.filter(({ id }) => id !== "OBS-02"),
        { stage: "Bagging" },
      ])
    )

    expect(rowsOf.parse(next.observations).map(({ id }) => id)).toEqual([
      "OBS-01",
      "OBS-03",
      "OBS-04",
      "OBS-05",
      "OBS-06",
    ])
  })
})

describe("the gate PG-1", () => {
  it("has two checks and two release rows until the other screens are built", () => {
    expect(
      unfinishedGate.checks.map(({ id, screen, needed }) => [
        id,
        screen,
        needed(noLimits),
      ])
    ).toEqual([
      [
        "CHK-01",
        SCOPE_AND_SIPOC,
        "4 of 4 boundaries, all of at least 5 interviewed, all of at least 5 SIPOC stages",
      ],
      ["CHK-02", GEMBA_AND_ISSUES, "At least 3 observations and 3 issues"],
    ])
    expect(unfinishedGate.releases.map(({ id }) => id)).toEqual([
      "REL-01",
      "REL-02",
    ])
    expect(Object.keys(unfinishedGate.signsFor)).toEqual(["PL", "DE", "AN"])
  })
})

describe("in production", () => {
  afterEach(() => {
    vi.unstubAllEnvs()
    vi.resetModules()
  })

  const start = async (environment: string) => {
    vi.resetModules()
    vi.stubEnv("NODE_ENV", environment)

    const { registeredTools } = await import("@/lib/tools")
    const { gateOf } = await import("@/lib/gates")
    const { openTracks } = await import("@/lib/project-routes")

    return {
      screens: registeredTools
        .filter(({ workbook }) => workbook === "03A")
        .map(({ id }) => id),
      gate: gateOf("03A"),
      openTracks,
    }
  }

  it("no screen, check or release row of 03A is registered", async () => {
    const { screens, gate } = await start("production")

    expect(screens).toEqual([])
    expect(gate).toEqual({ checks: [], releases: [], signsFor: {} })
  })

  it("they are in development, and new projects take the route in neither", async () => {
    const development = await start("development")

    expect(development.screens).toEqual([SCOPE_AND_SIPOC, GEMBA_AND_ISSUES])
    expect(development.gate.checks).toHaveLength(2)

    for (const { openTracks } of [development, await start("production")]) {
      expect(openTracks).not.toContain("AC-PR-A")
    }
  })
})
