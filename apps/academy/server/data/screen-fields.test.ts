import type { JsonObject } from "@imhogen/engine/db/schema"
import type { Field, ToolDefinition } from "@imhogen/engine/tools/define-tool"
import { describe, expect, it } from "vitest"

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
