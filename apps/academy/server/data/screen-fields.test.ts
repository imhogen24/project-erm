import type { JsonObject } from "@imhogen/engine/db/schema"
import { withGivenIds } from "@imhogen/engine/records/kept-ids"
import type { Field, ToolDefinition } from "@imhogen/engine/tools/define-tool"
import { getTool } from "@imhogen/engine/tools/registry"
import { describe, expect, it } from "vitest"

import { cadDfmaValues } from "@/lib/cad-dfma"
import { startingLimits } from "@/lib/project-limits"
import { CAD_CLASH_DFMA, PRELIM_LAYOUT } from "@/lib/tool-id"
import "@/lib/tools"
import {
  sampleCadDfma,
  samplePrelimLayout,
} from "@/scripts/db/seed-layout-rest"

import { answersIn, fieldsOf, workedOutOf } from "./screen-fields"

const toolWith = (...fields: Field[]): ToolDefinition => ({
  id: "T1",
  name: "Test",
  workbook: "02A",
  tier: "both",
  fields,
})

const drawing = {
  scene: "file:00000000-0000-4000-8000-000000000001",
  image: "file:00000000-0000-4000-8000-000000000002",
}

const text = (key: string) => ({ key, label: key, type: "text" as const })

describe("a chart", () => {
  const table: Field = {
    key: "scores",
    label: "Scores",
    type: "table",
    required: false,
    columns: [
      { ...text("option"), required: false },
      { key: "score", label: "Score", type: "number", required: false },
    ],
  }

  const chart = {
    key: "totals",
    label: "Total of each option",
    type: "diagram",
    kind: "chart",
    required: false,
    series: [{ column: "score", as: "bars", label: "Total score" }],
  } as const

  it("of a list the app works out has it under worked_out, and described", () => {
    const tool = toolWith(table, {
      ...chart,
      series: [...chart.series],
      from: {},
      worksFrom: ["scores"],
      name: { column: "option", label: "Option" },
    })

    const list = [{ option: "ALT-01 (Diesel)", score: 2.850267 }]
    const payload = answersIn({}, fieldsOf(tool))

    expect(fieldsOf(tool).at(-1)).toEqual({
      key: "totals",
      label: "Total of each option",
      type: "diagram",
      columns: [
        { key: "option", label: "Option", type: "text" },
        { key: "score", label: "Total score", type: "number" },
      ],
    })
    expect(payload).toEqual({})
    expect(workedOutOf(tool, payload, { totals: list })).toEqual({
      totals: list,
    })
  })

  it("of a table adds nothing", () => {
    const tool = toolWith(table, {
      ...chart,
      series: [...chart.series],
      from: { rows: "scores" },
      name: { column: "option" },
    })

    expect(fieldsOf(tool).map(({ key }) => key)).toEqual(["scores"])
  })
})

describe("an answer nobody gave", () => {
  const tool = toolWith(
    { ...text("typed"), required: false },
    { ...text("cleared"), required: false },
    { key: "yes", label: "Yes", type: "boolean", required: false },
    { key: "drawn", label: "Drawn", type: "drawing", required: false },
    {
      key: "rows",
      label: "Rows",
      type: "table",
      required: false,
      columns: [
        { ...text("a"), required: false },
        { ...text("b"), required: false },
      ],
    },
    {
      key: "none",
      label: "None",
      type: "table",
      required: false,
      columns: [{ ...text("a"), required: false }],
    }
  )

  it("is left out, though its field is described, and a row keeps its place", () => {
    const payload = answersIn(
      {
        typed: "x",
        cleared: "",
        yes: false,
        drawn: null,
        rows: [{ a: "1", b: "" }, { a: null }, { b: "2" }],
        none: [{}, { a: "" }],
        gone: "a field of long ago",
      },
      fieldsOf(tool)
    )

    expect(payload).toEqual({
      typed: "x",
      yes: false,
      rows: [{ a: "1" }, {}, { b: "2" }],
    })
    expect(fieldsOf(tool).map(({ key }) => key)).toEqual([
      "typed",
      "cleared",
      "yes",
      "drawn",
      "rows",
      "none",
    ])
  })
})

describe("what a file never holds", () => {
  it("who signed or logged, an email address and what the app keeps for itself", () => {
    const tool = toolWith(
      { ...text("kept"), required: false },
      { ...text("secret"), required: false, systemFilled: true, hidden: true },
      { key: "mail", label: "Email", type: "email", required: false },
      { key: "signed", label: "Signed", type: "signature", required: false },
      {
        key: "log",
        label: "Log",
        type: "table",
        required: false,
        columns: [
          { ...text("item"), required: false },
          {
            ...text("by"),
            required: false,
            systemFilled: true,
            loggedBy: "initials",
          },
        ],
      }
    )

    const values = {
      kept: "x",
      secret: "12",
      mail: "ama@university.example",
      signed: { signedBy: "Ama Owusu", signedAt: "2027-01-01" },
      log: [{ item: "Belt", by: "AO" }],
    }

    const payload = answersIn(values, fieldsOf(tool))

    expect(fieldsOf(tool).map(({ key }) => key)).toEqual(["kept", "log"])
    expect(payload).toEqual({ kept: "x", log: [{ item: "Belt" }] })
    expect(workedOutOf(tool, payload, { log: values.log })).toEqual({})
  })
})

describe("a table only the app fills in", () => {
  const tool = toolWith({
    key: "baseline",
    label: "Baseline",
    type: "table",
    required: false,
    readOnly: true,
    fixedRows: [{ dimension: "Scope" }, { dimension: "Flow" }],
    columns: [
      { ...text("dimension"), required: false },
      { ...text("outcome"), required: false, systemFilled: true },
      { ...text("inner"), required: false, systemFilled: true, hidden: true },
    ],
  })

  it("is given whole, its fixed cells too, as the payload has none of it", () => {
    const baseline = [
      { dimension: "Scope", outcome: "4 of 4", inner: "1" },
      { dimension: "Flow", outcome: "", inner: "" },
    ]

    expect(workedOutOf(tool, {}, { baseline })).toEqual({
      baseline: [
        { dimension: "Scope", outcome: "4 of 4" },
        { dimension: "Flow" },
      ],
    })
  })

  it("is left out when the app worked out none of it", () => {
    expect(workedOutOf(tool, {}, {})).toEqual({})
  })
})

describe("a type with inner parts", () => {
  it("names the parts of a concept grid, down to its drawings", () => {
    const tool = toolWith({
      key: "synthesis",
      label: "Synthesis",
      type: "conceptGrid",
      required: false,
      rowLabel: "FID",
      nameLabel: "Function",
      keptRows: { locked: ["name"], only: true },
      conceptName: "Concept",
      optionsFrom: {
        tool: "T2",
        field: "matrix",
        optionsKey: "options",
        nameKey: "name",
        pictureKey: "picture",
      },
      remarks: { key: "remarks", label: "Remarks" },
    })

    const synthesis = {
      rows: [{ name: "Slice" }],
      concepts: [
        {
          cells: [
            {
              pick: "1A Drum",
              picture: drawing,
              copiedFrom: { pick: "1A Drum", ...drawing },
            },
          ],
        },
      ],
      remarks: ["Fine"],
    }

    // Nothing is lost: every part is named.
    expect(answersIn({ synthesis }, fieldsOf(tool))).toEqual({ synthesis })
    expect(fieldsOf(tool)[0]!.columns!.map(({ label }) => label)).toEqual([
      "FID",
      "Concept",
      "Remarks",
    ])
  })

  it("names a score grid's parts and gives what it works out", () => {
    const tool = toolWith({
      key: "matrix",
      label: "Matrix",
      type: "scoreGrid",
      required: false,
      rowLabel: "Criterion",
      rows: ["Safe", "Cheap"],
      groupName: "synthesis",
      groupsName: "Syntheses",
      groupsFrom: { tool: "T2", field: "synthesis", conceptName: "concept" },
      scores: [
        { key: "knowledge", label: "Knowledge", min: 0, max: 1, decimals: 2 },
        { key: "confidence", label: "Confidence", min: 0, max: 1, decimals: 2 },
      ],
      believe: {
        label: "Believe",
        knowledge: "knowledge",
        confidence: "confidence",
      },
      totalLabel: "Total",
      summary: {
        label: "Summary",
        idLabel: "Concept ID",
        scoreLabel: "Believe Score",
        bands: {
          label: "Risk",
          ranges: [{ atLeast: 0.7, meaning: "Low" }, { meaning: "High" }],
        },
        decision: {
          label: "Decision",
          options: ["Selected", "Rejected"],
          exactlyOne: "Selected",
        },
        remarks: { label: "Remarks" },
      },
    })

    const matrix: JsonObject = {
      groups: [
        {
          source: true,
          scores: [{ knowledge: 1, confidence: 0.8 }, {}],
          decision: "Selected",
        },
      ],
    }

    const payload = answersIn({ matrix }, fieldsOf(tool))

    expect(payload).toEqual({ matrix })
    expect(workedOutOf(tool, payload, {})).toEqual({
      matrix: {
        groups: [
          {
            title: "Synthesis 1 · Concept A",
            scores: [{ believe: "0.80" }, {}],
            total: "0.80",
            meaning: "Low",
          },
        ],
      },
    })
  })
})

describe("an item grid", () => {
  const tool = toolWith({
    key: "pugh",
    label: "Pugh",
    type: "itemGrid",
    required: false,
    itemsFrom: {
      tool: "T2",
      field: "concepts",
      column: "id",
      describedBy: "n",
    },
    itemName: "concept",
    rowName: { one: "criterion", many: "criteria" },
    rows: { added: { least: 1 } },
    before: [
      { key: "weight", label: "Weight", type: "percentage", required: true },
    ],
    after: [],
    cells: [
      {
        key: "score",
        label: "Score",
        type: "number",
        min: 1,
        max: 5,
        decimals: 1,
      },
      { key: "option", label: "Option", type: "pick" },
      { key: "weighted", label: "Weighted", type: "worked" },
    ],
    foot: [
      { key: "total", label: "Total" },
      { key: "meaning", label: "Meaning", across: true },
    ],
  })

  it("keeps every answer under its IDs, and gives what is worked out", () => {
    const pugh = {
      rows: ["a"],
      own: { a: { weight: 100 } },
      cells: { C1: { a: { score: 4, option: { letter: "A", text: "Drum" } } } },
    }

    const worked = {
      cells: { C1: { a: { weighted: "4.00" } } },
      foot: {
        total: { own: { weight: "100" }, items: { C1: { weighted: "4.00" } } },
        meaning: { items: { C1: { across: "Good" } } },
      },
    }

    const payload = answersIn({ pugh }, fieldsOf(tool))

    expect(payload).toEqual({ pugh })
    expect(workedOutOf(tool, payload, { pughWorked: worked })).toEqual({
      pugh: worked,
    })
    // Every key is named, so nothing is lost when only those are kept.
    expect(answersIn({ pugh: worked }, fieldsOf(tool))).toEqual({
      pugh: worked,
    })
  })
})

describe("an item grid with a column the app works out", () => {
  it("has it under worked_out alone, as text", () => {
    const tool = toolWith({
      key: "scores",
      label: "Scores",
      type: "itemGrid",
      required: false,
      itemsFrom: {
        tool: "T2",
        field: "options",
        column: "id",
        describedBy: "n",
      },
      itemName: "option",
      rowName: { one: "criterion", many: "criteria" },
      rows: { added: { least: 1 } },
      before: [
        { key: "weight", label: "Weight", type: "worked", required: false },
      ],
      after: [],
      cells: [{ key: "score", label: "Score", type: "worked" }],
      foot: [],
    })

    const worked = {
      own: { a: { weight: "25.0%" } },
      cells: { A1: { a: { score: "4.51" } } },
      foot: {},
    }

    expect(fieldsOf(tool).at(-1)?.columns).toContainEqual(
      expect.objectContaining({
        key: "own",
        columns: [{ key: "weight", label: "Weight", type: "text" }],
      })
    )
    expect(workedOutOf(tool, {}, { scoresWorked: worked })).toEqual({
      scores: worked,
    })
  })
})

describe("cells worked out in some fixed rows (systemWhen)", () => {
  it("exports DFM-01 actual and DFM-04 target and actual in worked_out, and leaves DFM-02 and DFM-03 typed cells out", () => {
    const tool = getTool(CAD_CLASH_DFMA)!
    const prelim = withGivenIds(PRELIM_LAYOUT, undefined, samplePrelimLayout)
    const cadDfma = withGivenIds(CAD_CLASH_DFMA, undefined, sampleCadDfma)

    const live = cadDfmaValues(cadDfma, {
      limits: { ...startingLimits, max_dry_mass: 65 },
      records: { [PRELIM_LAYOUT]: prelim },
    })

    const payload = answersIn(cadDfma, fieldsOf(tool))
    const worked = workedOutOf(tool, payload, live)

    expect(worked.dfma).toEqual([
      { actual: "22", result: "Pass" },
      { result: "Pass" },
      { result: "Pass" },
      { target: "65", actual: "64.4", result: "Pass" },
      { result: "Not met" },
    ])
  })
})
