import { describe, expect, it } from "vitest"

import { defineApp } from "../app/app-definition"
import { fileReference } from "../fields/file-reference"
import { withLive } from "../fields/with-live"
import { testApp } from "../testing/test-app"
import { defineTool, fieldTypes, type Field } from "../tools/define-tool"

import {
  EMPTY,
  sectionsOf,
  textOf,
  uploadIdsOf,
  widestTable,
} from "./record-document"

defineApp({
  ...testApp,
  roles: ["PM", "HE"],
  workbooks: ["wb02"],
  currency: "GHS",
})

const upload = "0b9c0d3e-5b6a-4d4e-9f43-1d2b3c4d5e6f"

const tool = defineTool({
  id: "D9.9",
  name: "Test Tool",
  workbook: "wb02",
  fields: [
    { key: "client", label: "Client", type: "text", section: "1.0 Metadata" },
    { key: "due", label: "Due", type: "date", section: "1.0 Metadata" },
    { key: "note", label: "Note", type: "longText" },
    { key: "paid", label: "Paid", type: "boolean" },
    {
      key: "costs",
      label: "2.0 Costs",
      type: "table",
      columns: [
        { key: "item", label: "Item", type: "text" },
        { key: "amount", label: "Amount", type: "currency" },
        { key: "proof", label: "Proof", type: "fileLink" },
      ],
      subtotal: "amount",
      subtotalLabel: "Total",
    },
    {
      key: "checks",
      label: "3.0 Checks",
      type: "checklist",
      items: ["Scope read", "Budget read"],
    },
    { key: "signOff", label: "Sign-off", type: "signature", signedBy: ["PM"] },
  ],
})

describe("laying out a record", () => {
  it("keeps the tool page's sections, titles and order", () => {
    const sections = sectionsOf(tool, {})

    expect(sections.map((section) => [section.kind, section.title])).toEqual([
      ["rows", "1.0 Metadata"],
      ["rows", "More details"],
      ["table", "2.0 Costs"],
      ["table", "3.0 Checks"],
      ["text", "Sign-off"],
    ])
  })

  it("prints a section's heading once, on its first run, around its signatures", () => {
    const signed = defineTool({
      id: "TEST.SIGNED",
      name: "Signed",
      workbook: "wb02",
      fields: [
        { key: "a", label: "A", type: "text", section: "1.0 Answers" },
        {
          key: "aSign",
          label: "A Sign",
          type: "signature",
          signedBy: ["PM"],
          section: "1.0 Answers",
        },
        { key: "aDate", label: "Date", type: "date", section: "1.0 Answers" },
        {
          key: "bSign",
          label: "B Sign",
          type: "signature",
          signedBy: ["PM"],
          section: "2.0 Signatures",
        },
        {
          key: "bDate",
          label: "Date",
          type: "date",
          section: "2.0 Signatures",
        },
        {
          key: "cSign",
          label: "C Sign",
          type: "signature",
          signedBy: ["HE"],
          section: "2.0 Signatures",
        },
        {
          key: "cDate",
          label: "Date",
          type: "date",
          section: "2.0 Signatures",
        },
      ],
    })

    expect(
      sectionsOf(signed, {}).map((section) => [section.kind, section.title])
    ).toEqual([
      ["rows", "1.0 Answers"],
      ["text", "A Sign"],
      ["rows", ""],
      ["text", "B Sign"],
      ["rows", "2.0 Signatures"],
      ["text", "C Sign"],
      ["rows", ""],
    ])
  })

  it("prints an instruction titled with its section as that section's heading", () => {
    const declared = defineTool({
      id: "TEST.DECLARED",
      name: "Declared",
      workbook: "wb02",
      fields: [
        {
          key: "intro",
          label: "2.0 Declaration",
          type: "instruction",
          content: "By signing this document",
          section: "2.0 Declaration",
        },
        {
          key: "term1",
          label: "Term 1",
          type: "longText",
          section: "2.0 Declaration",
        },
      ],
    })

    expect(
      sectionsOf(declared, {}).map((section) => [section.kind, section.title])
    ).toEqual([
      ["text", "2.0 Declaration"],
      ["rows", ""],
    ])
  })

  it("shows an empty field as a dash and a missing signature as not signed", () => {
    const [metadata, , , , signature] = sectionsOf(tool, {})

    expect(metadata).toMatchObject({
      rows: [
        { label: "Client", value: EMPTY },
        { label: "Due", value: EMPTY },
      ],
    })
    expect(signature).toMatchObject({ text: "Not signed" })
  })

  it("writes each answer as text", () => {
    const sections = sectionsOf(
      tool,
      {
        client: "Acme",
        due: "2026-11-05",
        note: "Two lines\nof text",
        paid: true,
        costs: [
          { item: "Steel", amount: 1200.5, proof: fileReference(upload) },
          { item: "Labour", amount: "300", proof: "https://example.com/a.pdf" },
        ],
        checks: { "Scope read": true },
        signOff: { signedBy: "Pat", signedAt: "2026-11-06T10:00:00.000Z" },
      },
      new Map([[upload, "receipt.pdf"]])
    )

    expect(sections[0]).toMatchObject({
      rows: [
        { label: "Client", value: "Acme" },
        { label: "Due", value: "5 Nov 2026" },
      ],
    })
    expect(sections[1]).toMatchObject({
      rows: [
        { label: "Note", value: "Two lines\nof text" },
        { label: "Paid", value: "Yes" },
      ],
    })
    expect(sections[2]).toEqual({
      kind: "table",
      title: "2.0 Costs",
      columns: ["Item", "Amount", "Proof"],
      rows: [
        ["Steel", "GHS 1,200.50", "receipt.pdf"],
        ["Labour", "GHS 300.00", "https://example.com/a.pdf"],
      ],
      total: ["Total", "GHS 1,500.50", ""],
    })
    expect(sections[3]).toMatchObject({
      rows: [
        ["Scope read", "Yes"],
        ["Budget read", "No"],
      ],
    })
    expect(sections[4]).toMatchObject({ text: "Signed by Pat on 6 Nov 2026" })
  })

  it.each(["prefilledRows", "lockedRows"])(
    "shows a table's %s before anything is saved",
    (rows) => {
      const fixed = defineTool({
        id: "D9.8",
        name: "Fixed",
        workbook: "wb02",
        fields: [
          {
            key: "risks",
            label: "Risks",
            type: "table",
            [rows]: ["Scope", "Time"],
            columns: [
              { key: "area", label: "Area", type: "text" },
              { key: "level", label: "Level", type: "text" },
            ],
          },
        ],
      })

      expect(sectionsOf(fixed, {})[0]).toMatchObject({
        rows: [
          ["Scope", EMPTY],
          ["Time", EMPTY],
        ],
      })
    }
  )

  it("numbers rows and fills the bracketed names of fixed rows", () => {
    const template = defineTool({
      id: "D9.7",
      name: "Template",
      workbook: "wb02",
      fills: { "Client Name": "system" },
      fields: [
        {
          key: "clauses",
          label: "Clauses",
          type: "table",
          fixedRows: [{ text: "Agreed with [Client Name]." }],
          columns: [
            { key: "sn", label: "SN", type: "text", numbered: "2" },
            { key: "text", label: "Text", type: "longText" },
            {
              key: "status",
              label: "Status",
              type: "select",
              options: ["Active", "Archived"],
              startsAs: "Active",
            },
          ],
        },
      ],
    })

    const fills = { "Client Name": "Asante Mills" }

    expect(
      sectionsOf(template, {}, new Map(), undefined, fills)[0]
    ).toMatchObject({
      rows: [["2.1", "Agreed with Asante Mills.", "Active"]],
    })

    expect(
      sectionsOf(
        template,
        {
          clauses: [
            { text: "Agreed with [Client Name].", status: "Archived" },
            { text: "Added by the CA.", status: "Active" },
          ],
        },
        new Map(),
        undefined,
        fills
      )[0]
    ).toMatchObject({
      rows: [
        ["2.1", "Agreed with Asante Mills.", "Archived"],
        ["2.2", "Added by the CA.", "Active"],
      ],
    })
  })

  it("names an upload it cannot find as an uploaded file", () => {
    expect(
      textOf({ key: "f", label: "F", type: "fileLink" }, fileReference(upload))
    ).toBe("Uploaded file")
  })

  it("names what a PDF preview points to, among the fields around it", () => {
    const withAppendix = defineTool({
      id: "D9.8",
      name: "Contract",
      workbook: "wb02",
      fields: [
        { key: "client", label: "Client", type: "text", section: "Appendices" },
        {
          key: "sla",
          label: "Appendix D: Company SLA",
          type: "pdfPreview",
          section: "Appendices",
          source: { file: "company-sla.pdf", title: "Company SLA" },
        },
        {
          key: "brief",
          label: "Appendix A",
          type: "pdfPreview",
          section: "Appendices",
          source: { tool: "D9.9" },
        },
      ],
    })

    expect(sectionsOf(withAppendix, { client: "Ama" })).toEqual([
      {
        kind: "rows",
        title: "Appendices",
        rows: [
          { label: "Client", value: "Ama" },
          { label: "Appendix D: Company SLA", value: "Company SLA" },
          // A tool that is not registered is named by its ID.
          { label: "Appendix A", value: "D9.9" },
        ],
      },
    ])
  })

  it("finds the uploads of fields and table cells", () => {
    expect(
      uploadIdsOf(tool, {
        costs: [{ proof: fileReference(upload) }, { proof: "https://x.y/z" }],
      })
    ).toEqual([upload])
  })

  it("lays the live sums over the saved answers", () => {
    expect(
      withLive(
        { total: "", rows: [{ a: "1" }, { a: "2" }] },
        { total: "GHS 3.00", rows: [{ sum: "1" }, { sum: "3" }] }
      )
    ).toEqual({
      total: "GHS 3.00",
      rows: [
        { a: "1", sum: "1" },
        { a: "2", sum: "3" },
      ],
    })
  })
})

const picture = "3f0c8a1e-7a57-4d0e-8f43-9a2b3c4d5e6f"

const drawn = {
  scene: fileReference(upload),
  image: fileReference(picture),
}

// One field of every type, with an answer and what of it must be in the PDF.
const samples: Record<
  Field["type"],
  { field: object; answer?: object | string | number | boolean; says: string }
> = {
  text: { field: {}, answer: "Peeler", says: "Peeler" },
  longText: { field: {}, answer: "A long answer", says: "A long answer" },
  number: { field: {}, answer: 12.5, says: "12.5" },
  date: { field: {}, answer: "2026-11-05", says: "5 Nov 2026" },
  boolean: { field: {}, answer: true, says: "Yes" },
  currency: { field: {}, answer: 1200, says: "GHS 1,200.00" },
  percentage: { field: {}, answer: 15, says: "15%" },
  email: { field: {}, answer: "a@b.example", says: "a@b.example" },
  time: { field: {}, answer: "14:05", says: "14:05" },
  fileLink: {
    field: {},
    answer: "https://a.example/b",
    says: "https://a.example/b",
  },
  select: { field: { options: ["High", "Low"] }, answer: "Low", says: "Low" },
  pdfPreview: {
    field: { source: { file: "sla.pdf", title: "Company SLA" } },
    says: "Company SLA",
  },
  table: {
    field: { columns: [{ key: "a", label: "A", type: "text" }] },
    answer: [{ a: "In a cell" }],
    says: "In a cell",
  },
  checklist: {
    field: { items: ["Scope read"] },
    answer: { "Scope read": true },
    says: "Scope read",
  },
  signature: {
    field: { signedBy: ["PM"] },
    answer: { signedBy: "Pat", signedAt: "2026-11-06T10:00:00.000Z" },
    says: "Signed by Pat",
  },
  instruction: { field: { content: "Read this" }, says: "Read this" },
  staticList: { field: { items: ["First", "Second"] }, says: "Second" },
  diagram: {
    field: { kind: "operationsFlow", from: { stages: "stages" } },
    says: "Clean",
  },
  drawing: { field: {}, answer: drawn, says: picture },
  conceptGrid: {
    field: {
      rowLabel: "FID",
      nameLabel: "Function",
      keptRows: { locked: ["name"], only: true },
      conceptName: "concept",
      optionsFrom: {
        tool: "X",
        field: "matrix",
        optionsKey: "options",
        nameKey: "name",
        pictureKey: "picture",
      },
      remarks: { key: "remarks", label: "Remarks" },
    },
    answer: {
      rows: [{ name: "Cut" }],
      concepts: [{ cells: [{ pick: "1A Blade" }] }],
      remarks: ["Sharp"],
    },
    says: "1A Blade",
  },
  scoreGrid: {
    field: {
      rowLabel: "Criterion",
      rows: ["Safety"],
      groupName: "synthesis",
      groupsName: "syntheses",
      groupsFrom: { tool: "X", field: "grid", conceptName: "concept" },
      scores: [
        { key: "k", label: "K", min: 0, max: 1, decimals: 2 },
        { key: "c", label: "C", min: 0, max: 1, decimals: 2 },
      ],
      believe: { label: "Believe", knowledge: "k", confidence: "c" },
      totalLabel: "Total",
      summary: {
        label: "Summary",
        idLabel: "ID",
        scoreLabel: "Score",
        bands: { label: "Means", ranges: [{ meaning: "Good" }] },
        decision: { label: "Decision", options: ["Yes"], exactlyOne: "Yes" },
        remarks: { label: "Remarks" },
      },
    },
    answer: { groups: [{ scores: [{ k: 0.75, c: 0.5 }], remarks: "Fine" }] },
    says: "0.75",
  },
  itemGrid: {
    field: {
      itemsFrom: { tool: "X", field: "x", column: "id", describedBy: "name" },
      itemName: "concept",
      rowName: { one: "criterion", many: "criteria" },
      rows: { fixed: ["Safety"] },
      cells: [
        { key: "s", label: "S", type: "number", min: 1, max: 5, decimals: 1 },
      ],
      sources: { items: [{ id: "C1", name: "Drum" }], rows: [] },
    },
    answer: { own: {}, cells: { C1: { "1": { s: 4.5 } } } },
    says: "4.5",
  },
}

// The stages a diagram is drawn from.
const stages = {
  key: "stages",
  label: "Stages",
  type: "table",
  columns: [
    { key: "sid", label: "SID", type: "text", numbered: true },
    { key: "stage", label: "Stage", type: "text" },
    { key: "operators", label: "Operators", type: "select", options: ["HuS"] },
    {
      key: "upstream",
      label: "Upstream",
      type: "select",
      options: ["-"],
      optionsFromRows: { prefix: "" },
    },
    {
      key: "downstream",
      label: "Downstream",
      type: "select",
      options: ["-"],
      optionsFromRows: { prefix: "" },
    },
  ],
} as const

describe("a table without rows", () => {
  it("says what its definition says of it, and otherwise nothing of its own", () => {
    const sectionWith = (emptySays?: string) =>
      sectionsOf(
        defineTool({
          id: "D9.8",
          name: "Machines",
          workbook: "wb02",
          fields: [
            {
              key: "machines",
              label: "Machines",
              type: "table",
              readOnly: true,
              systemFilled: true,
              ...(emptySays && { emptySays }),
              columns: [{ key: "name", label: "Name", type: "text" }],
            },
          ],
        }),
        {}
      )[0]

    expect(sectionWith("No machines.")).toMatchObject({
      rows: [],
      emptySays: "No machines.",
    })
    expect(sectionWith()).not.toHaveProperty("emptySays")
  })
})

describe("every type of field", () => {
  it.each([...fieldTypes])("has its place in the PDF: %s", (type) => {
    // SAFETY: a type with no sample yet fails on the next line.
    const sample = samples[type as Field["type"]]

    expect(sample, `${type} needs a sample here`).toBeDefined()

    const sampled = defineTool({
      id: "TEST.EVERY",
      name: "Every",
      workbook: "wb02",
      // SAFETY: defineTool checks each field.
      fields: [
        ...(type === "diagram" ? [stages] : []),
        { ...sample.field, key: "sample", label: "Sample", type },
      ] as Field[],
    })

    const [last] = sectionsOf(sampled, {
      stages: [{ stage: "Clean" }],
      // SAFETY: each answer above is JSON.
      sample: (sample.answer ?? null) as string | null,
    }).slice(type === "scoreGrid" ? 0 : -1)

    expect(JSON.stringify(last)).toContain(sample.says)
  })

  it("is refused when it has none, and never left out unseen", () => {
    const unknown = {
      ...tool,
      // SAFETY: a type of a later screen, which the type check would refuse here.
      fields: [{ key: "x", label: "X", type: "hologram" } as never],
    }

    expect(() => sectionsOf(unknown, { x: "Something" })).toThrow(
      "A hologram field has no place in the PDF"
    )
  })
})

describe("cells of a table", () => {
  const targets = defineTool({
    id: "TEST.TARGETS",
    name: "Targets",
    workbook: "wb02",
    fields: [
      {
        key: "targets",
        label: "Targets",
        type: "table",
        columns: [
          {
            key: "id",
            label: "ID",
            type: "text",
            numbered: { prefix: "DS-", digits: 3, keptIn: "last" },
          },
          {
            key: "comparison",
            label: "Comparison",
            type: "select",
            options: ["At least", "Between"],
          },
          {
            key: "upTo",
            label: "Up to",
            type: "number",
            usedWhen: { column: "comparison", is: ["Between"] },
          },
          {
            key: "source",
            label: "Source",
            type: "select",
            multiple: true,
            options: ["LP-001: Peel 150 kg/hr", "LP-002: Lose less"],
          },
          { key: "quantity", label: "Qty", type: "number" },
          { key: "price", label: "Price", type: "number" },
          {
            key: "cost",
            label: "Cost",
            type: "currency",
            systemFilled: true,
            computed: { times: "quantity", by: "price" },
          },
        ],
      },
      {
        key: "last",
        label: "Last number given",
        type: "number",
        systemFilled: true,
        hidden: true,
      },
    ],
  })

  const cellsOf = (row: Record<string, string | number>) => {
    const [section] = sectionsOf(targets, { targets: [row] })

    return section?.kind === "table" ? section.rows[0] : undefined
  }

  it("reads an ID that stays with its row, never its place", () => {
    expect(cellsOf({ id: "DS-014" })?.[0]).toBe("DS-014")
  })

  it("shows - in a cell the choice does not use, also with a number left in it", () => {
    expect(cellsOf({ comparison: "At least", upTo: 7 })?.[2]).toBe("-")
    expect(cellsOf({ comparison: "Between", upTo: 7 })?.[2]).toBe("7")
    expect(cellsOf({ comparison: "Between" })?.[2]).toBe(EMPTY)
  })

  it("gives a picked ID its row's words, and one that is gone its ID", () => {
    expect(cellsOf({ source: "LP-001, LP-009" })?.[3]).toBe(
      "LP-001: Peel 150 kg/hr, LP-009"
    )
  })

  it("shows a worked-out amount as the screen words it", () => {
    expect(cellsOf({ cost: "234.00" })?.[6]).toBe("234.00")
    expect(cellsOf({ cost: "1,234.00" })?.[6]).toBe("1,234.00")
  })

  it("prints a row that is a card as a block, without the cells it does not use", () => {
    const cards = defineTool({
      ...targets,
      fields: targets.fields.map((field) =>
        field.type === "table" ? { ...field, layout: "cards" } : field
      ),
    })

    // The rest of the tool is a box of its own after them.
    const [first, second] = sectionsOf(cards, {
      targets: [
        { id: "DS-001", comparison: "At least", upTo: 7, quantity: 2 },
        { id: "DS-002", comparison: "Between", upTo: 7 },
      ],
    })

    const sections = [first!, second!]

    expect(sections.map(({ kind, title }) => [kind, title])).toEqual([
      ["rows", "Targets: DS-001"],
      ["rows", "Targets: DS-002"],
    ])

    const labels = sections.map((section) =>
      section.kind === "rows" ? section.rows.map(({ label }) => label) : []
    )

    expect(labels[0]).not.toContain("Up to")
    expect(labels[1]).toContain("Up to")
    // It turns no page on its side.
    expect(widestTable(sections)).toBe(0)
  })

  it("counts the columns of the widest table that is printed", () => {
    expect(widestTable(sectionsOf(targets, {}))).toBe(7)
    expect(widestTable([])).toBe(0)
  })
})
