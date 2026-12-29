import type { Section } from "@imhogen/engine/pdf/record-document"
import type { Field } from "@imhogen/engine/tools/define-tool"
import { getTool } from "@imhogen/engine/tools/registry"
import { describe, expect, it } from "vitest"

import "@/lib/tools"

import { privateIn, typedPeople } from "./private-cells"
import { readParts, rowName } from "./rows"

const TOOL = "02F-P6.3"

const text = (key: string, label: string) =>
  ({ key, label, type: "text", required: false }) as const

const kept = {
  ...text("id", "Test ID"),
  numbered: { prefix: "TST-", digits: 2, keptIn: "last" },
} as const

// One part of one screen, and what is read of it.
function read(
  sections: Section[],
  fields: Field[] = [text("answer", "Answer")],
  title = "Tests"
) {
  const [part] = readParts(
    [
      {
        phase: { number: 6 },
        parts: [
          {
            code: `${TOOL}:one`,
            name: `P6.3 Test vs spec: ${title}`,
            toolId: TOOL,
            title,
            fields: fields.map(({ key }) => key),
            sections,
          },
        ],
      },
    ],
    { fieldsOf: () => fields, isPrivate: privateIn(["Ama Osei"]) }
  )

  return {
    isDrawn: part!.isDrawn,
    rows: part!.rows.map((row) => [
      rowName(row),
      Object.fromEntries(row.cells.map(({ label, value }) => [label, value])),
    ]),
  }
}

describe("a part as rows", () => {
  it("has a row for each answer that is no table, by its label", () => {
    expect(
      read([
        {
          kind: "rows",
          title: "Tests",
          rows: [
            { label: "Problem", value: "Peeling is slow" },
            { label: "Empty", value: "—" },
          ],
        },
      ])
    ).toEqual({
      isDrawn: false,
      rows: [["P6.3 Problem", { Problem: "Peeling is slow" }]],
    })
  })

  it("has the ID of a table's row, or its table and place, and the total", () => {
    const table: Section = {
      kind: "table",
      title: "TESTS",
      columns: ["Test ID", "Target Limit"],
      rows: [
        ["TST-01", "At least 92 %"],
        ["", "—"],
        ["", "At most 3 s"],
      ],
      total: ["Subtotal", "7"],
    }

    const columns = [kept, text("target", "Target Limit")]

    expect(
      read(
        [table],
        [
          {
            key: "tests",
            label: "TESTS",
            type: "table",
            required: false,
            columns,
          },
        ]
      ).rows
    ).toEqual([
      ["P6.3 TST-01", { "Test ID": "TST-01", "Target Limit": "At least 92 %" }],
      ["P6.3 Tests, row 3", { "Target Limit": "At most 3 s" }],
      ["P6.3 Tests, Subtotal", { "Test ID": "Subtotal", "Target Limit": "7" }],
    ])
  })

  it("has a table that is no field's by place, such as a grid", () => {
    expect(
      read([
        {
          kind: "table",
          title: "Tests: C1",
          columns: ["No.", "Score"],
          rows: [["1", "4"]],
        },
      ]).rows
    ).toEqual([["P6.3 Tests: C1, row 1", { "No.": "1", Score: "4" }]])
  })

  it("reads a text, the note under a table, a list and a grid of concepts", () => {
    expect(
      read([
        { kind: "text", title: "Why", text: "It leaked" },
        { kind: "text", title: "", text: "No winner" },
        { kind: "list", title: "Steps", items: ["Wash", "Dry"] },
        {
          kind: "conceptGrid",
          title: "Grid",
          rowLabel: "FID",
          nameLabel: "Function",
          remarksLabel: "Remarks",
          concepts: ["Concept A"],
          rows: [
            { fid: "1", name: "Peel", cells: [{ pick: "Drum" }], remark: "—" },
          ],
        },
      ]).rows
    ).toEqual([
      ["P6.3 Why", { Why: "It leaked" }],
      ["P6.3 Tests, note", { Tests: "No winner" }],
      ["P6.3 Steps", { Steps: "Wash; Dry" }],
      ["P6.3 Grid, row 1", { FID: "1", Function: "Peel", "Concept A": "Drum" }],
    ])
  })

  it("reads a table with cards in a cell, and says that it has pictures", () => {
    const field: Field = {
      key: "tests",
      label: "Tests",
      type: "table",
      required: false,
      columns: [kept, text("notes", "Notes")],
    }

    expect(
      read(
        [
          {
            kind: "cardTable",
            title: "Tests",
            cardsTitle: "Options",
            rows: [
              {
                heading: [{ text: "TST-02", bold: false }],
                cards: [
                  { label: "A", lines: ["Drum", "Knife"], image: "file" },
                ],
                notes: [{ label: "Notes", value: "Good" }],
              },
            ],
          },
        ],
        [field]
      )
    ).toEqual({
      isDrawn: true,
      rows: [
        [
          "P6.3 TST-02",
          { "Test ID": "TST-02", Options: "A: Drum; Knife", Notes: "Good" },
        ],
      ],
    })
  })

  it("puts a row that is printed as blocks together again", () => {
    const cards: Field = {
      key: "tests",
      label: "Tests",
      type: "table",
      required: false,
      layout: "cards",
      columns: [kept, text("a", "A")],
    }

    const block = (title: string, value: string): Section => ({
      kind: "rows",
      title,
      rows: [{ label: "A", value }],
    })

    expect(
      read([block("Tests: TST-01", "x"), block("Tests: TST-02", "y")], [cards])
        .rows
    ).toEqual([
      ["P6.3 TST-01", { "Test ID": "TST-01", A: "x" }],
      ["P6.3 TST-02", { "Test ID": "TST-02", A: "y" }],
    ])

    const drawn: Field = {
      key: "tests",
      label: "Tests",
      type: "table",
      required: false,
      columns: [
        kept,
        text("a", "A"),
        { key: "picture", label: "Picture", type: "drawing", required: false },
        text("b", "B"),
      ],
    }

    const tail = (title: string, value: string): Section => ({
      kind: "rows",
      title,
      rows: [{ label: "B", value }],
    })

    expect(
      read(
        [
          block("TST-01", "x"),
          { kind: "drawing", title: "TST-01: Picture" },
          tail("TST-01", "1"),
          { kind: "drawing", title: "TST-02: Picture" },
          tail("TST-02", "2"),
        ],
        [drawn]
      )
    ).toEqual({
      isDrawn: true,
      rows: [
        ["P6.3 TST-01", { "Test ID": "TST-01", A: "x", B: "1" }],
        ["P6.3 TST-02", { "Test ID": "TST-02", B: "2" }],
      ],
    })
  })

  it("has no rows for a drawing or a diagram", () => {
    expect(read([{ kind: "drawing", title: "Layout", image: "x" }])).toEqual({
      isDrawn: true,
      rows: [],
    })
  })
})

describe("what is never sent", () => {
  it("is a signature, an email or a pick of a person, by its type", () => {
    const fields: Field[] = [
      { key: "sign", label: "Approval", type: "signature", required: false },
      {
        key: "tests",
        label: "Tests",
        type: "table",
        required: false,
        columns: [
          kept,
          { key: "mail", label: "Mail", type: "email", required: false },
          {
            key: "who",
            label: "Measured By",
            type: "select",
            required: false,
            options: [],
            optionsFromPeople: { from: "project" },
          },
          {
            key: "signed",
            label: "Checked",
            type: "signature",
            required: false,
          },
        ],
      },
    ]

    expect(
      read(
        [
          { kind: "text", title: "Approval", text: "Signed by Kofi on 3 May" },
          { kind: "drawing", title: "", image: "x", signature: true },
          {
            kind: "table",
            title: "Tests",
            columns: ["Test ID", "Mail", "Measured By", "Checked"],
            rows: [["TST-01", "at the bench", "Kofi", "Signed by Kofi"]],
          },
        ],
        fields
      )
    ).toMatchObject({
      isDrawn: false,
      rows: [["P6.3 TST-01", { "Test ID": "TST-01" }]],
    })
  })

  it.each([
    ["an email address", "Ask ama@x.example for it"],
    ["a phone number", "Call 024 123 4567 first"],
    ["a phone number before 'in'", "Call 024 123 4567 in the morning"],
    ["a solid phone number before 'in'", "Reach Ama on 0241234567 in Kumasi"],
    ["a phone number before 'a'", "0241234567 a supervisor"],
    ["a phone number before an initial", "024 123 4567 A. Mensah"],
    ["a Ghana +233 number before 'in'", "+233 24 123 4567 in Accra"],
    ["an international number before 'in'", "+44 20 7946 0958 in London"],
    ["a phone number in brackets", "Call Yaw on (024) 123 4567"],
    ["a country code in brackets", "(+233) 24 123 4567"],
    ["a trunk zero in brackets", "(0)24 123 4567"],
    ["a phone number with country code", "Call 233 24 123 4567 first"],
    ["a 233 phone number with 3-digit groups", "233 244 123 456"],
    ["a 233 number with bracketed zero", "233 (0)24 123 4567"],
    ["a 233 number with spaced bracketed zero", "233 (0) 24 123 4567"],
    ["a dotted 233 phone number", "233.24.123.4567"],
    ["a 9-digit Ghana number without leading zero", "24 123 4567"],
    ["a 233 number before an initial", "233 24 123 4567 G. Mensah"],
    ["a solid 233 number before an initial", "233241234567 G. Mensah"],
    ["a 9-digit number before an initial", "24 123 4567 G. Mensah"],
    ["a 233 number before a short name", "233 24 123 4567 Kw. Mensah"],
    ["a 233 number before Ma", "233 24 123 4567 Ma Afia"],
    ["a solid 233 number before Pa", "233241234567 Pa Kwesi"],
    ["a 233 number before a ministry", "233 24 123 4567 Min. of Works"],
    ["groups of three before an initial", "233 244 123 456 G. Mensah"],
    ["groups of three before a small initial", "233 244 123 456 g. mensah"],
    ["groups of three before Ma", "233 244 123 456 Ma Afia"],
    ["groups of three before Pa", "233 244 123 456 Pa Kwesi"],
    ["a number of other groups before a unit", "233 24 123 4567 kg"],
    ["groups of three with a plus before a unit", "+233 244 123 456 kg"],
    ["a phone number of another country", "Call +44 20 7946 0958"],
    ["somebody of the project", "Weighed by AMA  Osei, twice"],
  ])("is a cell with %s", (_name, value) => {
    const kept = [
      { label: "Mass", value: "168 kg on 2026-12-14, 150 to 1,150 kg" },
      { label: "Runs", value: "Runs: 233 244 255 266 kg" },
      { label: "Speed", value: "302 298 305 rpm" },
      { label: "Masses", value: "Masses 501 502 503 g" },
      { label: "Dwell", value: "Dwell 245 000 000 cycles" },
    ]

    expect(
      read([
        {
          kind: "rows",
          title: "Tests",
          rows: [{ label: "Note", value }, ...kept],
        },
      ]).rows
    ).toEqual(kept.map(({ label, value: cell }) => [`P6.3 ${label}`, { [label]: cell }]))
  })

  it("is what a team types into a column for people, each of them there", () => {
    for (const cell of typedPeople) {
      const [toolId, at] = cell.split(":")
      const [table, column] = at!.split(".")
      const field = getTool(toolId!)?.fields.find(({ key }) => key === table)

      expect(
        field?.type === "table" &&
          field.columns.some(({ key }) => key === column),
        cell
      ).toBe(true)
    }
  })
})
