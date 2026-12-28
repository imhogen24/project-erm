import { describe, expect, it } from "vitest"

import "../testing/test-app"

import type { JsonObject } from "../db/schema"
import { defineTool } from "../tools/define-tool"

import { looseEnds } from "./loose-ends"
import type { FieldError } from "./validate"

type Fields = Parameters<typeof defineTool>[0]["fields"]

const toolOf = (
  fields: Fields,
  more: Partial<Parameters<typeof defineTool>[0]> = {}
) =>
  defineTool({
    id: "99-L1",
    name: "Loose",
    workbook: "99",
    tier: "both",
    fields,
    ...more,
  })

const found = (
  fields: Fields,
  values: JsonObject,
  more: { missing?: FieldError[]; live?: JsonObject } = {}
) => looseEnds(toolOf(fields), { values, ...more }).map(({ text }) => text)

const text = (key: string, label: string, required = true) => ({
  key,
  label,
  type: "text" as const,
  required,
})

const background = [text("background", "Background Context")]

describe("placeholder text", () => {
  it.each<[string, string | undefined]>([
    ["TBD", 'Background Context: says "TBD"'],
    [
      "Steel grade to be confirmed by the workshop",
      'Background Context: says "to be confirmed"',
    ],
    ["to be determined", 'Background Context: says "to be determined"'],
    ["Colour: To Be Decided", 'Background Context: says "To Be Decided"'],
    ["Cost (tbc) and mass", 'Background Context: says "tbc"'],
    ["TBA", 'Background Context: says "TBA"'],
    [" ? ", 'Background Context: says "?"'],
    ["-", 'Background Context: says "-"'],
    ["OUTBDS-4", undefined],
    ["12 - 15 mm", undefined],
    ["Why? Because.", undefined],
  ])("%s", (typed, says) => {
    expect(found(background, { background: typed })).toEqual(says ? [says] : [])
  })

  it("names the cell by its table, row and column", () => {
    expect(
      found(
        [
          {
            key: "steps",
            label: "Steps",
            type: "table",
            columns: [
              text("name", "Name"),
              { key: "note", label: "Note", type: "longText" },
            ],
          },
        ],
        {
          steps: [
            { name: "Cut", note: "x" },
            { name: "Peel", note: "TBD" },
          ],
        }
      )
    ).toEqual(['Steps, Row 2, Note: says "TBD"'])
  })

  it("is not looked for in what people pick, and not said of a missing answer", () => {
    expect(
      found(
        [
          {
            key: "state",
            label: "State",
            type: "select",
            options: ["TBD", "Done"],
            required: true,
          },
        ],
        { state: "TBD" }
      )
    ).toEqual([])
    expect(
      found(
        background,
        { background: "TBD" },
        { missing: [{ field: "background", message: "Say more." }] }
      )
    ).toEqual([])
  })
})

// The number of the last ID a table gave out.
const lastId = {
  key: "lastId",
  label: "Last ID",
  type: "number" as const,
  systemFilled: true,
  hidden: true,
}

type Table = Extract<Fields[number], { type: "table" }>

const table = (
  columns: Table["columns"],
  more: Partial<Table> = {}
): Fields => [{ key: "rows", label: "Risks", type: "table", columns, ...more }]

describe("an optional column", () => {
  it("is one row, however many of its cells are empty", () => {
    const rows = Array.from({ length: 26 }, (_, index) => ({
      name: "A",
      notes: index < 4 ? " " : "x",
    }))

    expect(
      found(table([text("name", "Name"), text("notes", "Notes", false)]), {
        rows,
      })
    ).toEqual(["Notes: empty in 4 of 26 rows"])
  })

  it("has its table before it where two tables call a column the same", () => {
    const columns = [text("name", "Name"), text("notes", "Notes", false)]

    expect(
      found(
        [
          { key: "a", label: "Risks", type: "table", columns },
          { key: "b", label: "Costs", type: "table", columns },
        ],
        { a: [{ name: "x" }], b: [{ name: "x", notes: "y" }] }
      )
    ).toEqual(["Risks, Notes: empty in 1 of 1 row"])
  })

  it("leaves out what people never type", () => {
    expect(
      found(
        table(
          [
            { key: "label", label: "Label", type: "text" },
            {
              key: "sum",
              label: "Sum",
              type: "text",
              systemFilled: true,
            },
            { key: "sn", label: "SN", type: "text", numbered: true },
          ],
          { fixedRows: [{ label: "TBD" }] }
        ),
        { rows: [{ label: "TBD" }] }
      )
    ).toEqual([])
  })

  it("counts only the rows that use the cell", () => {
    const columns: Table["columns"] = [
      {
        key: "kind",
        label: "Kind",
        type: "select",
        options: ["Between", "At most"],
        required: true,
      },
      {
        key: "low",
        label: "Lowest",
        type: "number",
        usedWhen: { column: "kind", is: ["Between"], mayStayEmpty: true },
      },
      {
        key: "why",
        label: "Why",
        type: "text",
        requiredWhen: { column: "kind", is: "Between", message: "Say why." },
      },
    ]

    expect(
      found(
        table(columns),
        { rows: [{ kind: "Between" }, { kind: "At most" }, { kind: "" }] },
        {
          missing: [
            { field: "rows", row: 0, column: "why", message: "Say why." },
          ],
        }
      )
    ).toEqual(["Lowest: empty in 1 of 1 row"])
  })

  it("is not said while the app keeps it locked", () => {
    const fields: Fields = [
      lastId,
      ...table([
        {
          key: "id",
          label: "ID",
          type: "text",
          numbered: { prefix: "R", digits: 1, keptIn: "lastId" },
        },
        text("name", "Name"),
        { ...text("result", "Result", false), lockedWhile: "hold" },
      ]),
      {
        key: "hold",
        label: "Hold",
        type: "text",
        systemFilled: true,
        hidden: true,
      },
    ]

    const values = { rows: [{ name: "x" }] }

    expect(found(fields, values, { live: { hold: "Not safe" } })).toEqual([])
    expect(found(fields, values)).toEqual(["Result: empty in 1 of 1 row"])
  })

  it("says it of the parts of a list, and of a whole table with no rows", () => {
    const columns: Table["columns"] = [
      text("name", "Name"),
      {
        key: "options",
        label: "Options",
        type: "list",
        labels: "letters",
        itemName: "option",
        required: true,
        fields: [
          { key: "what", label: "What", type: "text", required: true },
          { key: "sketch", label: "Sketch", type: "drawing" },
        ],
      },
    ]

    expect(
      found(table(columns), {
        rows: [{ name: "a", options: [{ what: "TBD" }] }],
      })
    ).toEqual([
      'Risks, Row 1, Options: says "TBD"',
      "Options, Sketch: empty in 1 of 1 row",
    ])
    expect(found(table(columns), {})).toEqual(["Risks: empty"])
    expect(found(table(columns, { required: true }), {})).toEqual([])
  })
})

describe("an optional field", () => {
  it("is said when it is empty, whatever its type", () => {
    const optional = [
      { key: "a", label: "Text", type: "text" },
      { key: "b", label: "Long", type: "longText" },
      { key: "c", label: "Number", type: "number" },
      { key: "d", label: "Date", type: "date" },
      { key: "e", label: "Amount", type: "currency" },
      { key: "f", label: "Share", type: "percentage" },
      { key: "g", label: "Email", type: "email" },
      { key: "h", label: "Time", type: "time" },
      { key: "i", label: "File", type: "fileLink" },
      { key: "j", label: "Pick", type: "select", options: ["x"] },
      { key: "k", label: "Context diagram", type: "drawing" },
      { key: "l", label: "Ticks", type: "checklist", items: ["One"] },
    ] satisfies Fields

    expect(found(optional, {})).toEqual(
      optional.map(({ label }) => `${label}: empty`)
    )
    // Not when it is required: then it is missing.
    expect(
      found(
        optional.map((field) => ({ ...field, required: true })),
        {}
      )
    ).toEqual([])
  })

  it("is not said of an unticked box, or of what the app fills in", () => {
    expect(
      found(
        [
          { key: "ok", label: "Agreed", type: "boolean" },
          { key: "sum", label: "Sum", type: "text", systemFilled: true },
          {
            key: "read",
            label: "Read this",
            type: "instruction",
            content: "x",
          },
        ],
        {}
      )
    ).toEqual([])
  })

  it("is not said where another answer makes it not apply", () => {
    const tool = toolOf(
      [
        { key: "skip", label: "Not required", type: "boolean" },
        { key: "canvas", label: "Canvas", type: "drawing" },
        { key: "reason", label: "Reason", type: "longText" },
        {
          key: "status",
          label: "Status",
          type: "select",
          options: ["Yes", "No"],
          required: true,
        },
        {
          key: "detail",
          label: "Detail",
          type: "text",
          onlyWhen: { field: "status", is: "Yes" },
        },
      ],
      { skippable: { switch: "skip", fields: ["canvas"], reason: "reason" } }
    )

    const said = (values: JsonObject) =>
      looseEnds(tool, { values }).map((each) => each.text)

    expect(said({ skip: true, status: "No" })).toEqual([])
    expect(said({ status: "Yes" })).toEqual(["Canvas: empty", "Detail: empty"])
  })
})

describe("a grid", () => {
  const fields: Fields = [
    lastId,
    {
      key: "ideas",
      label: "Ideas",
      type: "table",
      required: true,
      columns: [
        {
          key: "id",
          label: "ID",
          type: "text",
          numbered: { prefix: "C", digits: 1, keptIn: "lastId" },
        },
        text("name", "Name"),
      ],
    },
    {
      key: "scores",
      label: "Pugh matrix",
      type: "itemGrid",
      itemsFrom: { field: "ideas", column: "id", describedBy: "name" },
      itemName: "concept",
      rowName: { one: "criterion", many: "criteria" },
      rows: { fixed: ["Safe", "Cheap"] },
      after: [{ key: "why", label: "Rationale", type: "text" }],
      cells: [
        {
          key: "score",
          label: "Score",
          type: "number",
          min: 1,
          max: 5,
          decimals: 0,
        },
      ],
    },
  ]

  const ideas = [{ id: "C1", name: "Drum" }]

  it("is empty as a whole, or by its columns", () => {
    expect(found(fields, { ideas })).toEqual(["Pugh matrix: empty"])
    expect(
      found(fields, {
        ideas,
        scores: {
          own: { "1": { why: "TBD" } },
          cells: { C1: { "1": { score: 3 } } },
        },
      })
    ).toEqual([
      'Pugh matrix, Safe, Rationale: says "TBD"',
      "Rationale: empty in 1 of 2 rows",
      "C1 Score: empty in 1 of 2 rows",
    ])
  })
})

it("puts placeholders first, then empty fields, then empty columns", () => {
  expect(
    found(
      [
        ...table([text("name", "Name"), text("notes", "Notes", false)]),
        text("extra", "Extra", false),
        ...background,
      ],
      { rows: [{ name: "x" }], background: "TBC" }
    )
  ).toEqual([
    'Background Context: says "TBC"',
    "Extra: empty",
    "Notes: empty in 1 of 1 row",
  ])
})
