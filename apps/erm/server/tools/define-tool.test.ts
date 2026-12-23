import { describe, expect, it } from "vitest"

import { defineTool, type ToolInput } from "@imhogen/engine/tools/define-tool"

const client = { key: "client", label: "Client", type: "text" } as const

describe("defineTool", () => {
  it("accepts a valid tool and returns it", () => {
    const tool = defineTool({
      id: "D1.1",
      name: "Client Email / Web Form",
      workbook: "wb01",
      fields: [client, { key: "budget", label: "Budget", type: "number" }],
    })

    expect(tool.id).toBe("D1.1")
    expect(tool.fields.map((field) => field.key)).toEqual(["client", "budget"])
  })

  it("accepts all six field types", () => {
    const tool = defineTool({
      id: "D1.1",
      name: "All types",
      workbook: "wb01",
      fields: [
        { key: "a", label: "A", type: "text" },
        { key: "b", label: "B", type: "longText" },
        { key: "c", label: "C", type: "number" },
        { key: "d", label: "D", type: "date" },
        { key: "e", label: "E", type: "boolean" },
        { key: "f", label: "F", type: "select", options: ["x", "y"] },
      ],
    })

    expect(tool.fields).toHaveLength(6)
  })

  it("treats a field as not required unless it says so", () => {
    const tool = defineTool({
      id: "D1.1",
      name: "Defaults",
      workbook: "wb01",
      fields: [client],
    })

    expect(tool.fields[0]!.required).toBe(false)
  })

  it("refuses two fields with the same key", () => {
    expect(() =>
      defineTool({
        id: "D1.1",
        name: "Duplicate",
        workbook: "wb01",
        fields: [client, { ...client, label: "Client again" }],
      })
    ).toThrow()
  })

  it("refuses a select field with no options", () => {
    expect(() =>
      defineTool({
        id: "D1.1",
        name: "Empty select",
        workbook: "wb01",
        fields: [{ key: "kind", label: "Kind", type: "select", options: [] }],
      })
    ).toThrow()
  })

  it("refuses a field type that does not exist", () => {
    expect(() =>
      defineTool({
        id: "D1.1",
        name: "Bad type",
        workbook: "wb01",
        // @ts-expect-error "banana" is not one of the six field types
        fields: [{ key: "x", label: "X", type: "banana" }],
      })
    ).toThrow()
  })

  it("refuses an inherited field that is also required", () => {
    expect(() =>
      defineTool({
        id: "D1.15",
        name: "Inherited and required",
        workbook: "wb01",
        fields: [
          {
            key: "totalValue",
            label: "Total value",
            type: "number",
            required: true,
            inherited: { tool: "D1.14", field: "totalValue" },
          },
        ],
      })
    ).toThrow()
  })

  it("accepts an inherited field that is not required", () => {
    const tool = defineTool({
      id: "D1.15",
      name: "Inherited",
      workbook: "wb01",
      fields: [
        {
          key: "totalValue",
          label: "Total value",
          type: "number",
          inherited: { tool: "D1.14", field: "totalValue" },
        },
      ],
    })

    expect(tool.fields[0]!.inherited).toEqual({
      tool: "D1.14",
      field: "totalValue",
    })
  })

  it("refuses a system option that is not one of the select's options", () => {
    expect(() =>
      defineTool({
        id: "D1.1",
        name: "System option",
        workbook: "wb01",
        fields: [
          {
            key: "status",
            label: "Status",
            type: "select",
            options: ["Pending", "Reviewed"],
            systemOptions: ["Approved"],
          },
        ],
      })
    ).toThrow()
  })

  it("refuses a tool with a blank id, name or workbook", () => {
    for (const bad of [
      { id: "", name: "N", workbook: "wb01" },
      { id: "D1.1", name: "", workbook: "wb01" },
      { id: "D1.1", name: "N", workbook: "" },
    ]) {
      expect(() => defineTool({ ...bad, fields: [client] })).toThrow()
    }
  })
})

const operands: Extract<ToolInput["fields"][number], { type: "table" }> = {
  key: "operands",
  label: "Operands",
  type: "table",
  columns: [
    {
      key: "operand",
      label: "Operand",
      type: "select",
      options: ["Material", "Energy", "Information", "Living thing"],
    },
    { key: "input", label: "Input", type: "text" },
  ],
  prefilledRows: ["Material", "Energy", "Information", "Living thing"],
}

function withFields(fields: ToolInput["fields"]) {
  return defineTool({
    id: "D1.3",
    name: "Technical Intake",
    workbook: "wb01",
    fields,
  })
}

describe("defineTool, the wider field types", () => {
  it("accepts every new field type", () => {
    const tool = withFields([
      operands,
      {
        key: "triage",
        label: "Triage",
        type: "checklist",
        items: ["Readable"],
      },
      { key: "pmSignature", label: "PM signature", type: "signature" },
      { key: "budget", label: "Budget", type: "currency" },
      { key: "share", label: "Share", type: "percentage" },
      { key: "senderEmail", label: "Sender email", type: "email" },
      { key: "timeReceived", label: "Time received", type: "time" },
      { key: "emailLink", label: "Email link", type: "fileLink" },
      {
        key: "script",
        label: "Script",
        type: "instruction",
        content: "Dear client",
      },
      {
        key: "exclusions",
        label: "Exclusions",
        type: "staticList",
        items: ["No FEA"],
      },
    ])

    expect(tool.fields).toHaveLength(10)
  })

  it("refuses a table with two columns sharing a key", () => {
    expect(() =>
      withFields([
        {
          key: "log",
          label: "Log",
          type: "table",
          columns: [
            { key: "note", label: "Note", type: "text" },
            { key: "note", label: "Note again", type: "longText" },
          ],
        },
      ])
    ).toThrow()
  })

  it("takes a column needed unless another holds a value, and refuses one that names no column or is always required", () => {
    type Unless = {
      required?: boolean
      requiredUnless: { column: string; is: string }
    }

    const table = (unless: Unless): ToolInput["fields"] => [
      {
        key: "log",
        label: "Log",
        type: "table",
        columns: [
          { key: "note", label: "Note", type: "text", required: true },
          { key: "kind", label: "Kind", type: "text", ...unless },
        ],
      },
    ]

    expect(() =>
      withFields(table({ requiredUnless: { column: "note", is: "N/A" } }))
    ).not.toThrow()
    expect(() =>
      withFields(table({ requiredUnless: { column: "other", is: "N/A" } }))
    ).toThrow()
    expect(() =>
      withFields(
        table({
          required: true,
          requiredUnless: { column: "note", is: "N/A" },
        })
      )
    ).toThrow()
  })

  it("refuses a table with no columns", () => {
    expect(() =>
      withFields([{ key: "log", label: "Log", type: "table", columns: [] }])
    ).toThrow()
  })

  it("refuses a table inside a table", () => {
    expect(() =>
      withFields([
        {
          key: "log",
          label: "Log",
          type: "table",
          columns: [
            // @ts-expect-error a table cell cannot hold a table
            { key: "inner", label: "Inner", type: "table", columns: [] },
          ],
        },
      ])
    ).toThrow()
  })

  it("keeps a table's read-only flag, and a table without it stays editable", () => {
    const tool = withFields([
      { ...operands, readOnly: true },
      { ...operands, key: "other" },
    ])

    expect(
      tool.fields.map((each) => each.type === "table" && each.readOnly)
    ).toEqual([true, undefined])
  })

  it("refuses prefilled rows that repeat a label", () => {
    expect(() =>
      withFields([{ ...operands, prefilledRows: ["Material", "Material"] }])
    ).toThrow()
  })

  it("refuses a prefilled label that the first column's options do not allow", () => {
    expect(() =>
      withFields([{ ...operands, prefilledRows: ["Material", "Water"] }])
    ).toThrow()
  })

  it("refuses prefilled rows when the first column cannot hold a label", () => {
    expect(() =>
      withFields([
        {
          key: "measures",
          label: "Measures",
          type: "table",
          columns: [{ key: "value", label: "Value", type: "number" }],
          prefilledRows: ["Length"],
        },
      ])
    ).toThrow()
  })

  it("accepts a subtotal on a currency column", () => {
    const tool = withFields([
      {
        key: "labour",
        label: "Labour",
        type: "table",
        columns: [
          { key: "module", label: "Module", type: "text" },
          { key: "cost", label: "Cost", type: "currency" },
        ],
        subtotal: "cost",
      },
    ])

    expect(tool.fields[0]).toMatchObject({ subtotal: "cost" })
  })

  it("refuses a subtotal on a column that is not currency, or not there", () => {
    for (const subtotal of ["module", "nope"]) {
      expect(() =>
        withFields([
          {
            key: "labour",
            label: "Labour",
            type: "table",
            columns: [
              { key: "module", label: "Module", type: "text" },
              { key: "cost", label: "Cost", type: "currency" },
            ],
            subtotal,
          },
        ])
      ).toThrow()
    }
  })

  it("accepts working days between two dates, totalled, and a date following the row above", () => {
    const tool = withFields([
      {
        key: "phases",
        label: "Phases",
        type: "table",
        subtotal: "days",
        columns: [
          {
            key: "start",
            label: "Start",
            type: "date",
            followsRowAbove: { column: "end", plusDays: 1 },
          },
          { key: "end", label: "End", type: "date" },
          {
            key: "days",
            label: "Days",
            type: "number",
            systemFilled: true,
            computed: { weekdaysFrom: "start", to: "end" },
          },
        ],
      },
    ])

    expect(tool.fields[0]).toMatchObject({ subtotal: "days" })
  })

  it("refuses working days the person types, or a date following a text column", () => {
    for (const columns of [
      [
        { key: "start", label: "Start", type: "date" },
        { key: "end", label: "End", type: "date" },
        {
          key: "days",
          label: "Days",
          type: "number",
          computed: { weekdaysFrom: "start", to: "end" },
        },
      ],
      [
        {
          key: "start",
          label: "Start",
          type: "date",
          followsRowAbove: { column: "note", plusDays: 1 },
        },
        { key: "note", label: "Note", type: "text" },
      ],
    ]) {
      expect(() =>
        withFields(
          // SAFETY: each list holds column shapes defineTool parses; it is
          // their rules, not their shape, the test checks.
          [
            { key: "phases", label: "Phases", type: "table", columns },
          ] as ToolInput["fields"]
        )
      ).toThrow()
    }
  })

  it("refuses a checklist with no items, or a repeated item", () => {
    for (const items of [[], ["Readable", "Readable"]]) {
      expect(() =>
        withFields([
          { key: "triage", label: "Triage", type: "checklist", items },
        ])
      ).toThrow()
    }
  })

  it("refuses a signature, instruction or static list marked required", () => {
    const fields: ToolInput["fields"] = [
      { key: "sig", label: "Sig", type: "signature", required: true },
      {
        key: "script",
        label: "Script",
        type: "instruction",
        content: "Dear client",
        required: true,
      },
      {
        key: "exclusions",
        label: "Exclusions",
        type: "staticList",
        items: ["No FEA"],
        required: true,
      },
    ]

    for (const field of fields) {
      expect(() => withFields([field])).toThrow()
    }
  })
})

describe("defineTool, PDF previews", () => {
  const appendix = {
    key: "appendixA",
    label: "Appendix A: D1.15 Project Brief & Draft Budget",
    type: "pdfPreview",
  } as const

  it("points to another tool, or to a stored PDF with its title", () => {
    const tool = withFields([
      { ...appendix, source: { tool: "D1.15" } },
      {
        ...appendix,
        key: "appendixD",
        source: { file: "company-sla.pdf", title: "Company SLA" },
      },
    ])

    expect(tool.fields.map((field) => field.type)).toEqual([
      "pdfPreview",
      "pdfPreview",
    ])
  })

  it("refuses a preview with no source, or a stored PDF with no title", () => {
    const fields = [
      { ...appendix },
      { ...appendix, source: {} },
      { ...appendix, source: { file: "company-sla.pdf" } },
      { ...appendix, source: { tool: "D1.15", file: "a.pdf", title: "A" } },
    ]

    for (const field of fields) {
      // SAFETY: each is a broken definition, to see it refused.
      expect(() => withFields([field as ToolInput["fields"][number]])).toThrow()
    }
  })

  it("refuses a stored PDF name that is not a plain lowercase .pdf", () => {
    for (const file of ["../secret.pdf", "Company SLA.pdf", "sla.docx", ""]) {
      expect(() =>
        withFields([{ ...appendix, source: { file, title: "SLA" } }])
      ).toThrow()
    }
  })

  it("refuses a preview marked required, inherited or system-filled", () => {
    const source = { tool: "D1.15" }

    const fields: ToolInput["fields"] = [
      { ...appendix, source, required: true },
      { ...appendix, source, systemFilled: true },
      {
        ...appendix,
        source,
        inherited: { tool: "D1.15", field: "budget" },
      },
    ]

    for (const field of fields) {
      expect(() => withFields([field])).toThrow()
    }
  })
})

describe("defineTool, tier variants", () => {
  it("serves both tiers unless it says otherwise", () => {
    expect(withFields([client]).tier).toBe("both")
  })

  it("accepts a Tier 3 variant that names the tool it replaces", () => {
    const tool = defineTool({
      id: "T3.D1.3a",
      name: "T3 Technical Intake",
      workbook: "wb01",
      tier: 3,
      replaces: "D1.3",
      fields: [client],
    })

    expect(tool).toMatchObject({ tier: 3, replaces: "D1.3" })
  })

  it("refuses a tool for both tiers that replaces another", () => {
    expect(() =>
      defineTool({
        id: "T3.D1.3a",
        name: "T3 Technical Intake",
        workbook: "wb01",
        replaces: "D1.3",
        fields: [client],
      })
    ).toThrow()
  })

  it("keeps a column unique across tables only on a unique text column each table has", () => {
    type PartColumn = {
      type: "text" | "number"
      unique?: true
      key?: string
    }

    const parts = (key: string, column: PartColumn) => ({
      key,
      label: key,
      type: "table" as const,
      columns: [{ key: "partNumber", label: "Part Number", ...column }],
    })

    const bom =
      (column: PartColumn, second = column) =>
      () =>
        defineTool({
          id: "D7.1",
          name: "Bill of Materials",
          workbook: "wb07",
          uniqueAcross: [{ tables: ["raw", "bought"], column: "partNumber" }],
          fields: [parts("raw", column), parts("bought", second)],
        })

    expect(bom({ type: "text", unique: true })).not.toThrow()
    expect(bom({ type: "text" })).toThrow(/unique text column/)
    expect(bom({ type: "number", unique: true })).toThrow(/unique text column/)
    expect(
      bom({ type: "text", unique: true }, { type: "text", key: "other" })
    ).toThrow(/unique text column/)
  })

  it("asks before signing only for a field the approver fills", () => {
    const review = (reviewFields?: [string]) => () =>
      defineTool({
        id: "D7.2",
        name: "Procurement List",
        workbook: "wb07",
        signInTurn: { order: ["sign"], approves: "sign" },
        ...(reviewFields && { reviewFields }),
        reviewNeeds: [{ field: "reason", message: "Give the reason" }],
        fields: [
          { key: "reason", label: "Reason", type: "longText" },
          {
            key: "sign",
            label: "Signature",
            type: "signature",
            signedBy: ["FO"],
          },
        ],
      })

    expect(review(["reason"])).not.toThrow()
    expect(review()).toThrow(/one the approver fills/)
    expect(() =>
      defineTool({
        id: "D7.2",
        name: "Procurement List",
        workbook: "wb07",
        signInTurn: { order: ["sign"], approves: "sign" },
        reviewFields: ["reason"],
        reviewNeeds: [
          {
            field: "reason",
            message: "Give the reason",
            unless: { field: "budegt", is: "No" },
          },
        ],
        fields: [
          { key: "reason", label: "Reason", type: "longText" },
          {
            key: "sign",
            label: "Signature",
            type: "signature",
            signedBy: ["FO"],
          },
        ],
      })
    ).toThrow(/budegt is not a select/)
  })

  it("refuses a tool that replaces itself", () => {
    expect(() =>
      defineTool({
        id: "D1.3",
        name: "Technical Intake",
        workbook: "wb01",
        tier: 3,
        replaces: "D1.3",
        fields: [client],
      })
    ).toThrow()
  })

  it("refuses a tier that does not exist", () => {
    expect(() =>
      defineTool({
        id: "D1.3",
        name: "Technical Intake",
        workbook: "wb01",
        // @ts-expect-error there is no Tier 2
        tier: 2,
        fields: [client],
      })
    ).toThrow()
  })
})

describe("defineTool, web request links", () => {
  const base = { id: "D1.4", name: "Acknowledgement", workbook: "wb01" }

  it("takes one column, or a column for each tier", () => {
    const tool = defineTool({
      ...base,
      fields: [
        {
          key: "email",
          label: "Email",
          type: "email",
          inherited: { request: "email" },
        },
        {
          key: "services",
          label: "Services",
          type: "text",
          inherited: {
            request: { Tier_1: "project_scope", Tier_3: "drafting_services" },
          },
        },
      ],
    })

    expect(tool.fields.map((field) => field.inherited)).toEqual([
      { request: { Tier_1: "email", Tier_3: "email" } },
      { request: { Tier_1: "project_scope", Tier_3: "drafting_services" } },
    ])
  })

  it("refuses a link that names a tool and a column of the request", () => {
    const both = { tool: "D1.3", field: "email", request: "email" }

    expect(() =>
      defineTool({
        ...base,
        fields: [
          { key: "email", label: "Email", type: "email", inherited: both },
        ],
      })
    ).toThrow()
  })

  it("refuses a request link on a table", () => {
    expect(() =>
      defineTool({
        ...base,
        fields: [
          {
            key: "rows",
            label: "Rows",
            type: "table",
            inherited: { request: "email" },
            columns: [{ key: "name", label: "Name", type: "text" }],
          },
        ],
      })
    ).toThrow()
  })

  it("refuses a request link on a table column", () => {
    expect(() =>
      defineTool({
        ...base,
        fields: [
          {
            key: "rows",
            label: "Rows",
            type: "table",
            columns: [
              {
                key: "name",
                label: "Name",
                type: "text",
                inherited: { request: "email" },
              },
            ],
          },
        ],
      })
    ).toThrow()
  })
})

type TableInput = Extract<ToolInput["fields"][number], { type: "table" }>

describe("defineTool, fixed rows of several columns", () => {
  const clauses = (
    extra: Partial<TableInput> = {},
    columns: TableInput["columns"] = []
  ): ToolInput => ({
    id: "D2.1",
    name: "Template",
    workbook: "wb02",
    fills: { "Client Name": "system", X: { field: "share" } },
    fields: [
      { key: "share", label: "Share", type: "percentage" },
      {
        key: "clauses",
        label: "Clauses",
        type: "table",
        fixedRows: [
          { category: "Parties", text: "With [Client Name], [X]% now." },
        ],
        columns: [
          { key: "sn", label: "SN", type: "text", numbered: "2" },
          { key: "category", label: "Category", type: "text" },
          { key: "text", label: "Text", type: "longText" },
          {
            key: "status",
            label: "Status",
            type: "select",
            options: ["Active", "Archived"],
            startsAs: "Active",
          },
          ...columns,
        ],
        ...extra,
      },
    ],
  })

  it("accepts fixed rows, a numbered column and a starting option", () => {
    expect(defineTool(clauses()).fields).toHaveLength(2)
  })

  it("accepts a column numbered by the row alone, and refuses a bad start", () => {
    const counted = (numbered: true | string): ToolInput => ({
      id: "D2.1",
      name: "Template",
      workbook: "wb02",
      fields: [
        {
          key: "assumptions",
          label: "Assumptions",
          type: "table",
          columns: [
            { key: "sn", label: "SN", type: "text", numbered },
            { key: "assumption", label: "Assumption", type: "text" },
          ],
        },
      ],
    })

    expect(defineTool(counted(true)).fields).toHaveLength(1)
    expect(() => defineTool(counted("two"))).toThrow(
      "A numbered column counts from a number"
    )
  })

  it("refuses a fixed value for a column that is not there", () => {
    expect(() =>
      defineTool(clauses({ fixedRows: [{ clause: "Parties" }] }))
    ).toThrow("Not a column of this table")
  })

  it("refuses a fixed value in the numbered column", () => {
    expect(() => defineTool(clauses({ fixedRows: [{ sn: "2.1" }] }))).toThrow(
      "A fixed row fixes only a column the form writes"
    )
  })

  it("refuses fixed rows beside labelled rows", () => {
    expect(() => defineTool(clauses({ lockedRows: ["Parties"] }))).toThrow(
      "not both"
    )
  })

  it("refuses a starting option the select does not have", () => {
    expect(() =>
      defineTool(
        clauses({}, [
          {
            key: "kind",
            label: "Kind",
            type: "select",
            options: ["A"],
            startsAs: "B",
          },
        ])
      )
    ).toThrow("A column starts as one of its select's options")
  })

  it("refuses a bracketed name nobody fills", () => {
    expect(() =>
      defineTool(
        clauses({
          fixedRows: [{ category: "Parties", text: "With [Client Name] [Y]" }],
        })
      )
    ).toThrow("is not listed in fills")
  })

  it("refuses a fill from a field the tool does not have", () => {
    expect(() =>
      defineTool({ ...clauses(), fills: { X: { field: "missing" } } })
    ).toThrow("which holds no value")
  })

  it("refuses locking on submit for a tool with no Submit", () => {
    expect(() =>
      defineTool({ ...clauses(), locksOnSubmit: true, withoutSubmit: true })
    ).toThrow("A tool without Submit cannot lock on submit")
  })

  it("refuses a living record with a Submit", () => {
    expect(() => defineTool({ ...clauses(), living: true })).toThrow(
      "A living record has no Submit, no approval and no signing that locks it"
    )
    expect(() =>
      defineTool({ ...clauses(), living: true, withoutSubmit: true })
    ).not.toThrow()
  })
})

describe("defineTool, a table's PDF preview column", () => {
  const mapped = (
    extra: Partial<TableInput["columns"][number]> = {},
    preview: Partial<TableInput["columns"][number]> = {}
  ): ToolInput => ({
    id: "D2.2",
    name: "Draft",
    workbook: "wb02",
    fields: [
      {
        key: "variables",
        label: "Variables",
        type: "table",
        fixedRows: [{ variable: "Client", source: "D1.3" }],
        columns: [
          { key: "variable", label: "Variable", type: "text" },
          // SAFETY: each test adds options a text column takes.
          {
            key: "value",
            label: "Value",
            type: "text",
            ...extra,
          } as TableInput["columns"][number],
          // SAFETY: each test adds options a preview column takes.
          {
            key: "source",
            label: "Source Reference",
            type: "pdfPreview",
            ...preview,
          } as TableInput["columns"][number],
        ],
      },
    ],
  })

  it("takes each fixed row's tool from the row", () => {
    expect(defineTool(mapped()).fields).toHaveLength(1)
  })

  it("refuses a preview column that must be answered", () => {
    expect(() => defineTool(mapped({}, { required: true }))).toThrow(
      "A column the form never writes is never required"
    )
  })

  it("takes a hint for each fixed row, and refuses one for a row it does not have", () => {
    expect(
      defineTool(mapped({ placeholders: ["e.g. Acme Ltd"] })).fields
    ).toHaveLength(1)
    expect(() => defineTool(mapped({ placeholders: ["One", "Two"] }))).toThrow(
      "A placeholder is for one of the table's fixed rows"
    )
  })
})

describe("defineTool, values filled on lock and submit rules", () => {
  const routed = (extra: Partial<ToolInput> = {}): ToolInput => ({
    id: "D2.2",
    name: "Draft",
    workbook: "wb02",
    fields: [
      { key: "ready", label: "Ready?", type: "select", options: ["Yes", "No"] },
      {
        key: "draftedBy",
        label: "Drafted By",
        type: "text",
        systemFilled: true,
        filledOnLock: "submittedBy",
      },
      {
        key: "draftDate",
        label: "Date",
        type: "date",
        systemFilled: true,
        filledOnLock: "lockedAt",
      },
    ],
    ...extra,
  })

  it("accepts who submitted as text and the lock's day as a date", () => {
    expect(defineTool(routed()).fields).toHaveLength(3)
  })

  it("refuses a field filled on lock that the form could write", () => {
    expect(() =>
      defineTool(
        routed({
          fields: [
            {
              key: "draftedBy",
              label: "Drafted By",
              type: "text",
              filledOnLock: "submittedBy",
            },
          ],
        })
      )
    ).toThrow("A field filled on lock is system-filled")
  })

  it("refuses the lock's day in a text field", () => {
    expect(() =>
      defineTool(
        routed({
          fields: [
            {
              key: "draftDate",
              label: "Date",
              type: "text",
              systemFilled: true,
              filledOnLock: "lockedAt",
            },
          ],
        })
      )
    ).toThrow("a date for when it locked")
  })

  it("accepts a submit rule on one of a select's options", () => {
    expect(
      defineTool(
        routed({
          submitWhen: [{ field: "ready", is: "Yes", message: "Say Yes" }],
        })
      ).submitWhen
    ).toHaveLength(1)
  })

  it("refuses a submit rule on an option or field that is not there", () => {
    expect(() =>
      defineTool(
        routed({
          submitWhen: [{ field: "ready", is: "Maybe", message: "Say Yes" }],
        })
      )
    ).toThrow("ready is not a select with the option")
    expect(() =>
      defineTool(
        routed({
          submitWhen: [{ field: "draftedBy", is: "Yes", message: "Say Yes" }],
        })
      )
    ).toThrow("is not a select")
  })
})

describe("defineTool, picking one of a table's fixed rows", () => {
  function picking(
    pickOne: { column: string; needs?: string[] },
    fixedRows: Record<string, string>[] = [
      { option: "Standard", fee: "0" },
      { option: "Full" },
    ]
  ): ToolInput {
    return {
      id: "T3.D2.2a",
      name: "Pick",
      workbook: "wb02",
      fields: [
        {
          key: "options",
          label: "Options",
          type: "table",
          fixedRows,
          pickOne,
          columns: [
            { key: "picked", label: "Check One", type: "boolean" },
            { key: "option", label: "Option", type: "text" },
            { key: "fee", label: "Fee", type: "currency" },
          ],
        },
      ],
    }
  }

  it("accepts a yes/no column picked, a column it needs, and a fixed amount", () => {
    expect(
      defineTool(picking({ column: "picked", needs: ["fee"] })).fields[0]
    ).toMatchObject({ pickOne: { column: "picked", needs: ["fee"] } })
  })

  it("refuses a pick in a column that is not yes/no", () => {
    expect(() => defineTool(picking({ column: "option" }))).toThrow(
      "A row is picked in a yes/no column the form writes"
    )
  })

  it("refuses a pick that needs a column the table lacks", () => {
    expect(() =>
      defineTool(picking({ column: "picked", needs: ["notes"] }))
    ).toThrow("notes is not an optional column the form writes")
  })

  it("refuses a fixed amount that is not a number", () => {
    expect(() =>
      defineTool(
        picking({ column: "picked" }, [{ option: "Standard", fee: "free" }])
      )
    ).toThrow(/free.{1,2} is not a number/)
  })

  it("refuses a fixed percentage outside 0 to 100", () => {
    const share = (text: string): ToolInput => ({
      id: "T3.D2.2a",
      name: "Share",
      workbook: "wb02",
      fields: [
        {
          key: "shares",
          label: "Shares",
          type: "table",
          fixedRows: [{ share: text }],
          columns: [{ key: "share", label: "Share", type: "percentage" }],
        },
      ],
    })

    expect(() => defineTool(share("101"))).toThrow(
      "is not a percentage from 0 to 100"
    )
    expect(defineTool(share("100")).fields).toHaveLength(1)
  })
})

describe("defineTool, signing in turn", () => {
  const signature = (key: string): ToolInput["fields"][number] => ({
    key,
    label: key,
    type: "signature",
    signedBy: ["PM"],
  })

  function signed(
    signInTurn: ToolInput["signInTurn"],
    extra: Partial<ToolInput> = {}
  ): ToolInput {
    return {
      id: "T3.D2.2a",
      name: "Signed in turn",
      workbook: "wb02",
      signInTurn,
      fields: [client, signature("first"), signature("second")],
      ...extra,
    }
  }

  it("accepts signatures in turn with an approving one among them", () => {
    expect(
      defineTool(signed({ order: ["first", "second"], approves: "first" }))
        .signInTurn
    ).toEqual({ order: ["first", "second"], approves: "first" })
  })

  it("refuses a turn that is not a signature, or one named twice", () => {
    expect(() =>
      defineTool(signed({ order: ["client"], approves: "client" }))
    ).toThrow("client is not a signature field")
    expect(() =>
      defineTool(signed({ order: ["first", "first"], approves: "first" }))
    ).toThrow("A signature is signed in turn once")
  })

  it("refuses an approving signature that is not signed in turn", () => {
    expect(() =>
      defineTool(signed({ order: ["first"], approves: "second" }))
    ).toThrow("second is not one of the signatures signed in turn")
  })

  it("refuses a tool that locks on submit", () => {
    expect(() =>
      defineTool(
        signed(
          { order: ["first", "second"], approves: "second" },
          { locksOnSubmit: true }
        )
      )
    ).toThrow("A tool signed in turn is submitted, then approved")
  })
})

describe("defineTool, reviews that send work back", () => {
  const review = (extra: Partial<ToolInput> = {}): ToolInput => ({
    id: "D2.3",
    name: "Review",
    workbook: "wb02",
    fields: [
      {
        key: "status",
        label: "Status",
        type: "select",
        options: ["Approved", "Revisions Required"],
      },
      {
        key: "next",
        label: "Next Step",
        type: "text",
        systemFilled: true,
        shownFrom: { field: "status", values: { Approved: "Go on" } },
      },
    ],
    ...extra,
  })

  it("takes a text shown from a select's answer", () => {
    expect(defineTool(review()).fields).toHaveLength(2)
  })

  it("refuses a shown text from a field that is not a select, or an option it lacks", () => {
    const [status, next] = review().fields

    expect(() =>
      defineTool(
        review({
          fields: [
            status!,
            // SAFETY: each test changes options a system-filled text takes.
            {
              ...next!,
              shownFrom: { field: "status", values: { Rejected: "Stop" } },
            } as ToolInput["fields"][number],
          ],
        })
      )
    ).toThrow(/Rejected\W+ is not one of status's options/)
    expect(() =>
      defineTool(
        review({
          fields: [
            status!,
            // SAFETY: each test changes options a system-filled text takes.
            {
              ...next!,
              shownFrom: { field: "next", values: { Approved: "Go" } },
            } as ToolInput["fields"][number],
          ],
        })
      )
    ).toThrow("next is not a select of this tool")
  })

  it("refuses a shown text the form would write", () => {
    const [status, next] = review().fields

    expect(() =>
      defineTool(
        review({
          fields: [
            status!,
            // SAFETY: each test changes options a system-filled text takes.
            { ...next!, systemFilled: false } as ToolInput["fields"][number],
          ],
        })
      )
    ).toThrow("A field shown from another field's answer is system-filled text")
  })

  it("sends back on one of a select's options, never itself", () => {
    expect(
      defineTool(
        review({
          sendsBackTo: {
            field: "status",
            is: "Revisions Required",
            tools: ["D2.2"],
          },
        })
      ).sendsBackTo
    ).toEqual({ field: "status", is: "Revisions Required", tools: ["D2.2"] })
    expect(() =>
      defineTool(
        review({
          sendsBackTo: { field: "status", is: "Maybe", tools: ["D2.2"] },
        })
      )
    ).toThrow(/status is not a select with the option/)
    expect(() =>
      defineTool(
        review({
          sendsBackTo: { field: "status", is: "Approved", tools: ["D2.3"] },
        })
      )
    ).toThrow("A tool cannot send itself back")
  })

  it("takes hints for the rows a table with no fixed rows starts with", () => {
    expect(
      withFields([
        {
          key: "rows",
          label: "Rows",
          type: "table",
          columns: [
            {
              key: "note",
              label: "Note",
              type: "text",
              placeholders: ["", "e.g. Section 2.1"],
            },
          ],
        },
      ]).fields
    ).toHaveLength(1)
  })
})

describe("defineTool, signing from a field and answers that decide", () => {
  const route: ToolInput["fields"][number] = {
    key: "route",
    label: "Route",
    type: "select",
    options: ["In app", "On paper"],
  }

  const sentAt: ToolInput["fields"][number] = {
    key: "sentAt",
    label: "Sent at",
    type: "text",
    systemFilled: true,
  }

  function tool(fields: ToolInput["fields"], extra: Partial<ToolInput> = {}) {
    return defineTool({
      id: "D2.11",
      name: "Signed from a field",
      workbook: "wb02",
      fields: [route, sentAt, ...fields],
      ...extra,
    })
  }

  const signature = (
    extra: Partial<
      Extract<ToolInput["fields"][number], { type: "signature" }>
    > = {}
  ): ToolInput["fields"][number] => ({
    key: "clientSignature",
    label: "Client",
    type: "signature",
    signedBy: ["Client"],
    ...extra,
  })

  it("signs from a field the system fills on a draft, and may lock on submit", () => {
    expect(
      tool([signature()], {
        signInTurn: { order: ["clientSignature"], from: "sentAt" },
        locksOnSubmit: true,
      }).signInTurn
    ).toEqual({ order: ["clientSignature"], from: "sentAt" })
  })

  it("refuses to sign from a field the form writes, or one filled on lock", () => {
    expect(() =>
      tool([signature()], {
        signInTurn: { order: ["clientSignature"], from: "route" },
      })
    ).toThrow(
      "route is not a field the system fills while the record is a draft"
    )
    expect(() =>
      tool(
        [
          signature(),
          {
            key: "lockedOn",
            label: "Locked on",
            type: "date",
            systemFilled: true,
            filledOnLock: "lockedAt",
          },
        ],
        { signInTurn: { order: ["clientSignature"], from: "lockedOn" } }
      )
    ).toThrow(
      "lockedOn is not a field the system fills while the record is a draft"
    )
  })

  it("refuses an answer that is not one of the select's options", () => {
    expect(() =>
      tool([signature({ onlyWhen: { field: "route", is: "In ap" } })])
    ).toThrow(/clientSignature waits for route to be .*In ap/)
    expect(() =>
      tool([
        {
          key: "tracker",
          label: "Tracker",
          type: "table",
          readOnlyWhen: { field: "sentAt", is: "In app" },
          columns: [{ key: "status", label: "Status", type: "text" }],
        },
      ])
    ).toThrow(/tracker waits for sentAt to be .*In app/)
  })

  const table = (when: {
    field: string
    is: string
  }): ToolInput["fields"][number] => ({
    key: "tasks",
    label: "Tasks",
    type: "table",
    fixedRows: [{ task: "Export the PDF" }],
    columns: [
      { key: "task", label: "Task", type: "text" },
      {
        key: "status",
        label: "Status",
        type: "select",
        options: ["Pending", "Done"],
      },
    ],
    setOnLock: [{ row: 0, column: "status", is: "Done", when }],
  })

  it("refuses a cell set on lock whose condition is not a select's option", () => {
    expect(() => tool([table({ field: "route", is: "In ap" })])).toThrow(
      /route is not a select with the option.*In ap/
    )
    expect(() => tool([table({ field: "sentAt", is: "In app" })])).toThrow(
      /sentAt is not a select with the option/
    )
    expect(tool([table({ field: "route", is: "In app" })]).fields).toHaveLength(
      3
    )
  })

  it("keeps a first view only in a field the system fills", () => {
    expect(() => tool([signature({ viewedAs: "route" })])).toThrow(
      "clientSignature keeps its first view in route, which is not a field the system fills"
    )
    expect(
      tool([
        signature({
          viewedAs: "sentAt",
          onlyWhen: { field: "route", is: "In app" },
        }),
      ]).fields
    ).toHaveLength(3)
  })
})

describe("a tool in parts, decided by a select", () => {
  const decision = {
    key: "decision",
    label: "Decision",
    type: "select" as const,
    options: ["Approved", "Revise"],
  }

  const comments = {
    key: "comments",
    label: "Comments",
    type: "text" as const,
  }

  function tool(extra: Partial<ToolInput>) {
    return () =>
      defineTool({
        id: "P9.9",
        name: "Parts",
        workbook: "wb05",
        fields: [client, decision, comments],
        ...extra,
      })
  }

  it("takes parts its fields name, and refuses a part it lacks", () => {
    expect(
      tool({
        parts: [
          { key: "a", title: "A" },
          { key: "b", title: "B" },
        ],
        fields: [
          { ...client, part: "a" },
          { ...decision, part: "b" },
        ],
      })
    ).not.toThrow()
    expect(
      tool({
        parts: [
          { key: "a", title: "A" },
          { key: "b", title: "B" },
        ],
        fields: [{ ...client, part: "c" }],
      })
    ).toThrow()
  })

  it("takes a review decided by one of the approver's selects, with its reason", () => {
    const decides = {
      field: "decision",
      approve: "Approved",
      reason: "comments",
    }

    expect(
      tool({ reviewFields: ["decision", "comments"], reviewDecides: decides })
    ).not.toThrow()
    expect(
      tool({ reviewFields: ["decision"], reviewDecides: decides })
    ).toThrow()
    expect(
      tool({
        reviewFields: ["decision", "comments"],
        reviewDecides: { ...decides, approve: "Yes" },
      })
    ).toThrow()
  })

  it("keeps a table of only its fixed rows to tables that have them", () => {
    const steps = {
      key: "steps",
      label: "Steps",
      type: "table" as const,
      onlyFixedRows: true,
      columns: [{ key: "step", label: "Step", type: "text" as const }],
    }

    expect(
      tool({ fields: [{ ...steps, fixedRows: [{ step: "P2.1" }] }] })
    ).not.toThrow()
    expect(tool({ fields: [steps] })).toThrow()
  })
})

describe("defineTool, a plan's following dates, picks of other rows and worked-out cells", () => {
  const plan: ToolInput["fields"][number] = {
    key: "plan",
    label: "Plan",
    type: "table",
    prefilledRows: ["A", "B"],
    columns: [
      { key: "phase", label: "Phase", type: "text" },
      { key: "start", label: "Start", type: "date" },
    ],
  }

  it("takes a date following another table, a pick of other rows, days, a difference and a date not before another", () => {
    expect(() =>
      withFields([
        plan,
        {
          key: "tasks",
          label: "Tasks",
          type: "table",
          startsWithRow: 5,
          columns: [
            { key: "link", label: "Link", type: "select", options: ["A"] },
            {
              key: "start",
              label: "Start",
              type: "date",
              followsRowOf: {
                table: "plan",
                by: "link",
                match: "phase",
                column: "start",
              },
            },
            {
              key: "end",
              label: "End",
              type: "date",
              notBefore: "start",
            },
            {
              key: "days",
              label: "Days",
              type: "number",
              systemFilled: true,
              computed: { daysFrom: "start", to: "end" },
            },
            { key: "target", label: "Target", type: "text" },
            { key: "actual", label: "Actual", type: "text" },
            {
              key: "variance",
              label: "Variance",
              type: "text",
              systemFilled: true,
              computed: { difference: "target", less: "actual" },
            },
            {
              key: "dependency",
              label: "Dependency",
              type: "select",
              options: ["None"],
              optionsFromRows: { prefix: "Task " },
            },
            {
              key: "follows",
              label: "Follows",
              type: "select",
              options: [],
              optionsFromRows: { prefix: "Task " },
            },
          ],
        },
      ])
    ).not.toThrow()
  })

  it("refuses a date following a table or column that is not there, or days the person types", () => {
    for (const columns of [
      [
        { key: "link", label: "Link", type: "text" },
        {
          key: "start",
          label: "Start",
          type: "date",
          followsRowOf: {
            table: "plan",
            by: "link",
            match: "phase",
            column: "end",
          },
        },
      ],
      [
        {
          key: "start",
          label: "Start",
          type: "date",
          followsRowOf: {
            table: "plan",
            by: "link",
            match: "phase",
            column: "start",
          },
        },
      ],
      [
        { key: "start", label: "Start", type: "date" },
        { key: "end", label: "End", type: "date" },
        {
          key: "days",
          label: "Days",
          type: "number",
          computed: { daysFrom: "start", to: "end" },
        },
      ],
      [
        { key: "note", label: "Note", type: "text" },
        { key: "end", label: "End", type: "date", notBefore: "note" },
      ],
    ]) {
      expect(() =>
        withFields(
          // SAFETY: each list holds column shapes defineTool parses; it is
          // their rules, not their shape, the test checks.
          [
            plan,
            { key: "tasks", label: "Tasks", type: "table", columns },
          ] as ToolInput["fields"]
        )
      ).toThrow()
    }
  })
})

describe("defineTool, a compute load and dropped blank rows", () => {
  type Table = Extract<ToolInput["fields"][number], { type: "table" }>

  type Load = {
    loadOf: string[]
    over: { value: number; says: string }[]
    otherwise: string
  }

  const numbers: ToolInput["fields"] = [
    { key: "width", label: "Width", type: "number" },
    { key: "samples", label: "Samples", type: "number" },
  ]

  // `typed` makes the load a column the person types, not the system's.
  const load = (computed: Load, fields = numbers, typed = false) =>
    withFields([
      ...fields,
      {
        key: "rows",
        label: "Rows",
        type: "table",
        columns: [
          { key: "name", label: "Name", type: "text" },
          typed
            ? { key: "load", label: "Load", type: "text", computed }
            : {
                key: "load",
                label: "Load",
                type: "text",
                systemFilled: true,
                computed,
              },
        ],
      },
    ])

  const bands: Load = {
    loadOf: ["width", "samples"],
    over: [
      { value: 100, says: "High" },
      { value: 10, says: "Medium" },
    ],
    otherwise: "Low",
  }

  it("takes a load from number fields of the tool, highest band first", () => {
    expect(() => load(bands)).not.toThrow()
  })

  it("refuses a load from a text field, a field not there, bands out of order or said twice, or a column the person types", () => {
    expect(() =>
      load(bands, [
        { key: "width", label: "Width", type: "text" },
        { key: "samples", label: "Samples", type: "number" },
      ])
    ).toThrow()
    expect(() => load({ ...bands, loadOf: ["width", "height"] })).toThrow()
    expect(() => load({ ...bands, over: [...bands.over].reverse() })).toThrow()
    expect(() => load({ ...bands, otherwise: "High" })).toThrow()
    expect(() => load(bands, numbers, true)).toThrow()
  })

  it("drops blank rows only from a table that passes them by", () => {
    const table = (
      options: Pick<Table, "blankRowsIgnored" | "blankRowsDropped">
    ) =>
      withFields([
        {
          key: "rows",
          label: "Rows",
          type: "table",
          columns: [{ key: "name", label: "Name", type: "text" }],
          ...options,
        },
      ])

    expect(() =>
      table({ blankRowsIgnored: true, blankRowsDropped: true })
    ).not.toThrow()
    expect(() => table({ blankRowsDropped: true })).toThrow()
  })
})

describe("defineTool, rows each signed by the person they name", () => {
  type Column = Extract<
    ToolInput["fields"][number],
    { type: "table" }
  >["columns"][number]

  const technician: Column = {
    key: "technician",
    label: "Technician",
    type: "select",
    required: true,
    options: [],
    optionsFromPeople: { from: "project", roles: ["T"] },
  }

  const gloves: Column = {
    key: "gloves",
    label: "Gloves",
    type: "select",
    options: ["Yes", "No"],
    warnsOn: ["No"],
  }

  const signed = (signedByColumn = "technician"): Column => ({
    key: "technicianSignature",
    label: "Technician Signature",
    type: "signature",
    signedByColumn,
  })

  function tool(
    columns: Column[],
    extra: Partial<ToolInput> = {},
    required = true
  ) {
    return defineTool({
      id: "D8.3",
      name: "Safety Briefing & PPE Log",
      workbook: "wb08",
      locksWhenRowsSigned: "attendance",
      fields: [
        {
          key: "attendance",
          label: "Attendance",
          type: "table",
          required,
          columns,
        },
      ],
      ...extra,
    })
  }

  it("takes a row's signature by the person its select of people picks, and answers that warn", () => {
    const defined = tool([technician, gloves, signed()])

    expect(defined.locksWhenRowsSigned).toBe("attendance")
  })

  it("refuses a signer that is not a required select of people in the table", () => {
    expect(() => tool([technician, gloves, signed("gloves")])).toThrow(
      "gloves is not a required select of people in this table"
    )
    expect(() => tool([technician, signed("supervisor")])).toThrow(
      "supervisor is not a required select of people in this table"
    )
    expect(() =>
      tool([{ ...technician, required: undefined }, signed()])
    ).toThrow("technician is not a required select of people in this table")
  })

  it("refuses a warning answer that is not one of the options", () => {
    expect(() =>
      tool([technician, { ...gloves, warnsOn: ["Maybe"] }, signed()])
    ).toThrow("Maybe is not an option of gloves")
  })

  it("locks only on a required table with a row signature, and by nothing else", () => {
    const refused =
      "attendance is not a required table with a signature its rows' people sign"

    expect(() => tool([technician, gloves])).toThrow(refused)
    expect(() => tool([technician, signed()], {}, false)).toThrow(refused)
    expect(() =>
      tool([technician, { ...signOff, key: "technicianSignature" }])
    ).toThrow(refused)
    expect(() => tool([technician, signed()], { locksOnSubmit: true })).toThrow(
      "A tool locked by its rows' signatures is submitted, and nothing else locks it"
    )
  })

  const status: Column = {
    key: "status",
    label: "Status",
    type: "select",
    options: ["Pending", "Done"],
  }

  const signOff: Column = {
    key: "signOff",
    label: "Supervisor Sign-off",
    type: "signature",
    signedBy: ["WS"],
    signableWhen: { column: "status", is: "Done" },
  }

  function workOrder(columns: Column[]) {
    return defineTool({
      id: "D8.1",
      name: "Job Process Sheet",
      workbook: "wb08",
      fields: [{ key: "tasks", label: "Tasks", type: "table", columns }],
    })
  }

  it("takes a sign-off by a role on a row whose answer allows it", () => {
    const defined = workOrder([technician, status, signOff])

    expect(defined.fields[0]).toMatchObject({
      columns: [{}, {}, { signedBy: ["WS"] }],
    })
  })

  it("signs a row by its person or by a role, never both or neither", () => {
    const both = { ...signOff, signedByColumn: "technician" }
    const neither = { ...signOff, signedBy: undefined, signableWhen: undefined }

    const message =
      "A signature in a row is signed either by the person its row picks (signedByColumn) or by a role (signedBy)"

    expect(() => workOrder([technician, status, both])).toThrow(message)
    expect(() => workOrder([technician, status, neither])).toThrow(message)
  })

  it("waits only a role's sign-off on an option of a select of the table", () => {
    expect(() =>
      workOrder([
        technician,
        status,
        { ...signOff, signableWhen: { column: "status", is: "Finished" } },
      ])
    ).toThrow("status is not a select of this table with the option")
    expect(() =>
      workOrder([
        technician,
        status,
        {
          key: "technicianSignature",
          label: "Technician Signature",
          type: "signature",
          signedByColumn: "technician",
          signableWhen: { column: "status", is: "Done" },
        },
      ])
    ).toThrow("Only a sign-off by a role waits on an answer of its row")
  })

  it("takes a role's sign-off on site, its name starting on a text column", () => {
    const operator: Column = {
      key: "operatorName",
      label: "Operator Name",
      type: "text",
    }

    const onSite = {
      ...signOff,
      onSite: true as const,
      namedFrom: "operatorName",
    }

    expect(workOrder([operator, status, onSite]).fields[0]).toMatchObject({
      columns: [{}, {}, { onSite: true }],
    })
    expect(() =>
      workOrder([operator, status, { ...onSite, namedFrom: "status" }])
    ).toThrow("signOff's name starts on a text column, and only on site")
    expect(() =>
      workOrder([operator, status, { ...signOff, namedFrom: "operatorName" }])
    ).toThrow("signOff's name starts on a text column, and only on site")
    expect(() =>
      workOrder([
        technician,
        status,
        {
          key: "technicianSignature",
          label: "Technician Signature",
          type: "signature",
          signedByColumn: "technician",
          onSite: true,
        },
      ])
    ).toThrow("Only a sign-off by a role is given on site")
  })

  it("waits a sign-off on columns of the table being filled in", () => {
    expect(
      workOrder([
        technician,
        status,
        { ...signOff, signableWhen: { filled: ["technician", "status"] } },
      ]).fields[0]
    ).toMatchObject({ columns: [{}, {}, { signedBy: ["WS"] }] })
    expect(() =>
      workOrder([
        technician,
        status,
        { ...signOff, signableWhen: { filled: ["completedOn"] } },
      ])
    ).toThrow("completedOn is not a column of this table")
  })

  it("freezes a signed row only on a table of fixed rows alone", () => {
    const freezing = {
      ...signOff,
      inOrder: true as const,
      freezesRow: true as const,
    }

    expect(() => workOrder([technician, status, freezing])).toThrow(
      "Only a table of fixed rows alone keeps a signed row as it was"
    )

    const traveler = defineTool({
      id: "D8.4",
      name: "Fabrication Routing Traveler",
      workbook: "wb08",
      fields: [
        {
          key: "stages",
          label: "Stages",
          type: "table",
          onlyFixedRows: true,
          fixedRows: [{ stage: "1. Cut" }, { stage: "2. Weld" }],
          columns: [
            { key: "stage", label: "Stage", type: "text" },
            technician,
            status,
            freezing,
          ],
        },
      ],
    })

    expect(traveler.fields[0]).toMatchObject({
      columns: [{}, {}, {}, { inOrder: true, freezesRow: true }],
    })
  })
})

describe("defineTool, an inspection of another tool's record", () => {
  const inspection = {
    id: "D8.5",
    name: "In-Process QC Log",
    workbook: "wb08",
    fields: [
      {
        key: "batchName",
        label: "Batch",
        type: "text" as const,
        systemFilled: true,
      },
      {
        key: "cleared",
        label: "Cleared?",
        type: "select" as const,
        options: ["Yes", "No"],
      },
      {
        key: "points",
        label: "Points",
        type: "table" as const,
        columns: [
          { key: "parameter", label: "Parameter", type: "text" as const },
          { key: "measured", label: "Measured", type: "text" as const },
        ],
      },
    ],
  }

  it("is raised for any of another tool's records, by hand", () => {
    expect(
      defineTool({
        ...inspection,
        manyRecords: {
          noun: "Inspection",
          field: "batchName",
          of: "D8.4",
          listed: ["batchName"],
        },
      }).manyRecords
    ).toMatchObject({ of: "D8.4" })
    expect(() =>
      defineTool({
        ...inspection,
        manyRecords: {
          noun: "Inspection",
          field: "batchName",
          of: "D8.4",
          picked: "text",
          listed: ["batchName"],
        },
      })
    ).toThrow("one of them")
    expect(() =>
      defineTool({
        ...inspection,
        manyRecords: {
          noun: "Inspection",
          field: "batchName",
          of: "D8.4",
          onePerRow: true,
          listed: ["batchName"],
        },
      })
    ).toThrow("is raised by hand")
  })

  it("announces each answer on lock", () => {
    const defined = defineTool({
      ...inspection,
      announcesOnLock: [
        {
          notifies: ["WS"],
          message: "[batchName] cleared",
          when: { field: "cleared", is: "Yes" },
        },
        {
          notifies: ["WS", "LE"],
          message: "[batchName] held",
          when: { field: "cleared", is: "No" },
        },
      ],
    })

    expect([defined.announcesOnLock].flat()).toHaveLength(2)
    expect(() =>
      defineTool({
        ...inspection,
        announcesOnLock: [{ notifies: ["WS"], message: "[gauge] read" }],
      })
    ).toThrow("[gauge] is not a field of this tool")
  })
})

describe("defineTool, a record raised for a typed name", () => {
  const batch = {
    id: "D8.4",
    name: "Fabrication Routing Traveler",
    workbook: "wb08",
    fields: [
      {
        key: "batchName",
        label: "Batch / Assembly Name",
        type: "text" as const,
        systemFilled: true,
      },
    ],
  }

  it("keeps the name in a system-filled text and waits on no other tool", () => {
    expect(
      defineTool({
        ...batch,
        manyRecords: {
          noun: "Batch",
          field: "batchName",
          picked: "text",
          listed: ["batchName"],
        },
      }).manyRecords
    ).toMatchObject({ picked: "text" })
    expect(() =>
      defineTool({
        ...batch,
        manyRecords: {
          noun: "Batch",
          field: "batchName",
          picked: "text",
          needsLocked: "D7.7",
          listed: ["batchName"],
        },
      })
    ).toThrow("A typed name waits on no other tool's record")
  })
})

describe("defineTool, announcements", () => {
  function tool(extra: Partial<ToolInput>) {
    return defineTool({
      id: "D8.1",
      name: "Job Process Sheet",
      workbook: "wb08",
      fields: [
        {
          key: "roadblocks",
          label: "Roadblocks",
          type: "select",
          options: ["Yes", "No"],
        },
        { key: "notes", label: "Notes", type: "longText" },
      ],
      ...extra,
    })
  }

  it("tells roles on submit what the record says, filled from its fields", () => {
    const defined = tool({
      announcesOnSubmit: {
        notifies: ["PM"],
        message: "Held up: [notes]",
        when: { field: "roadblocks", is: "Yes" },
      },
    })

    expect(defined.announcesOnSubmit?.notifies).toEqual(["PM"])
  })

  it("refuses a name or an answer the tool does not have", () => {
    expect(() =>
      tool({ announcesOnSubmit: { notifies: ["PM"], message: "[missing]" } })
    ).toThrow("[missing] is not a field of this tool")
    expect(() =>
      tool({
        announcesOnSubmit: {
          notifies: ["PM"],
          message: "Held up",
          when: { field: "roadblocks", is: "Maybe" },
        },
      })
    ).toThrow("roadblocks is not a select with the option")
  })
})

describe("defineTool, a review answered by an earlier signer", () => {
  const notice = (reviewedBy: string) => ({
    id: "D8.6",
    name: "Fabrication Completion Notice",
    workbook: "wb08",
    signInTurn: {
      order: ["qaSignature", "leSignature"],
      approves: "leSignature",
      reviewedBy,
    },
    reviewFields: ["rework"],
    fields: [
      {
        key: "rework",
        label: "Rework resolved?",
        type: "select" as const,
        options: ["Pending", "Done"],
      },
      {
        key: "qaSignature",
        label: "QA Officer Signature",
        type: "signature" as const,
        signedBy: ["QA" as const],
      },
      {
        key: "leSignature",
        label: "Head of Operations Signature",
        type: "signature" as const,
        signedBy: ["LE" as const],
      },
    ],
  })

  it("takes a signature signed before the approving one", () => {
    expect(defineTool(notice("qaSignature")).signInTurn).toMatchObject({
      reviewedBy: "qaSignature",
    })
  })

  it("refuses one signed after it, or not in turn", () => {
    expect(() => defineTool(notice("leSignature"))).toThrow(
      /not a signature signed in turn before leSignature/
    )
    expect(() => defineTool(notice("rework"))).toThrow(
      /not a signature signed in turn before leSignature/
    )
  })
})

describe("defineTool, a signature waiting on a table's column", () => {
  const checklist = (column: string, is: string) => ({
    id: "D9.1",
    name: "QA Testing Checklist",
    workbook: "wb09",
    fields: [
      {
        key: "checks",
        label: "2.0 Document & equipment verification",
        type: "table" as const,
        columns: [
          { key: "item", label: "Required Item", type: "text" as const },
          {
            key: "status",
            label: "Verification Status",
            type: "select" as const,
            options: ["Pass", "Fail"],
          },
        ],
      },
      {
        key: "qaSignature",
        label: "QA Officer Signature",
        type: "signature" as const,
        signedBy: ["QA" as const],
        signWhen: [
          { field: "checks", column, is, message: "Every item must Pass" },
        ],
      },
    ],
  })

  it("takes a select column and one of its options", () => {
    expect(() => defineTool(checklist("status", "Pass"))).not.toThrow()
  })

  it("refuses a column that is not a select, or an option it lacks", () => {
    expect(() => defineTool(checklist("item", "Pass"))).toThrow(
      /qaSignature is signed when checks\.item holds \\?"Pass/
    )
    expect(() => defineTool(checklist("status", "Done"))).toThrow(
      /qaSignature is signed when checks\.status holds \\?"Done/
    )
  })
})

describe("defineTool, an inspection run in runs", () => {
  type Many = {
    picked?: "date"
    startsOnLock?: true
    needsLocked?: string
    onePerRow?: true
    runs?: { failsWhen: { field: string; column: string; is: string }[] }
  }

  const inspection = (many: Many, runType: "number" | "text" = "number") => ({
    id: "D9.2",
    name: "Visual Inspection Log",
    workbook: "wb09",
    manyRecords: {
      noun: "Run",
      field: "run",
      runs: {
        failsWhen: [{ field: "checks", column: "result", is: "Fail" }],
      },
      listed: ["run"],
      ...many,
    },
    fields: [
      {
        key: "run",
        label: "Run",
        type: runType,
        systemFilled: true,
      },
      {
        key: "checks",
        label: "2.0 Surface quality checklist",
        type: "table" as const,
        columns: [
          {
            key: "result",
            label: "Pass/Fail",
            type: "select" as const,
            options: ["Pass", "Fail"],
          },
          { key: "notes", label: "Notes", type: "text" as const },
        ],
      },
    ],
  })

  it("takes a system-filled number for the run and a select column it fails on", () => {
    expect(defineTool(inspection({})).manyRecords?.runs).toEqual({
      failsWhen: [{ field: "checks", column: "result", is: "Fail" }],
    })
  })

  it("refuses runs raised for anything else, or started on another tool's lock", () => {
    expect(() => defineTool(inspection({ picked: "date" }))).toThrow(
      /one of them/
    )
    expect(() =>
      defineTool(
        inspection({ startsOnLock: true, needsLocked: "D9.1", onePerRow: true })
      )
    ).toThrow(/Runs and records the app raises start as the app says/)
  })

  it("refuses a run kept in text, or failing on a column that is not a select", () => {
    expect(() => defineTool(inspection({}, "text"))).toThrow(
      /run is not a system-filled number field/
    )
    expect(() =>
      defineTool(
        inspection({
          runs: {
            failsWhen: [{ field: "checks", column: "notes", is: "Fail" }],
          },
        })
      )
    ).toThrow(/A run fails when checks\.notes holds/)
  })
})

describe("defineTool, a numbered asset ID, a filled check and large render files", () => {
  type Column = Extract<
    ToolInput["fields"][number],
    { type: "table" }
  >["columns"][number]

  const prefix: ToolInput["fields"] = [
    { key: "code", label: "Code", type: "text" },
    { key: "variant", label: "Variant", type: "text" },
  ]

  const table = (column: Column, fields = prefix) =>
    withFields([
      ...fields,
      {
        key: "rows",
        label: "Rows",
        type: "table",
        columns: [{ key: "name", label: "Name", type: "text" }, column],
      },
    ])

  it("builds an ID from a field and the row's number padded to two digits", () => {
    expect(() =>
      table({
        key: "id",
        label: "ID",
        type: "text",
        systemFilled: true,
        computed: {
          joined: [{ text: "RND-" }, { field: "code" }, { rowNumber: 2 }],
        },
      })
    ).not.toThrow()
    expect(() =>
      table({
        key: "id",
        label: "ID",
        type: "text",
        systemFilled: true,
        computed: { joined: [{ rowNumber: 0 }] },
      })
    ).toThrow()
  })

  it("checks fields of the tool are filled, said two ways, in a system column", () => {
    const check = {
      filledOf: ["code", "variant"],
      says: "Valid",
      otherwise: "Missing prefix",
    }

    expect(() =>
      table({
        key: "check",
        label: "Check",
        type: "text",
        systemFilled: true,
        computed: check,
      })
    ).not.toThrow()
    expect(() =>
      table({ key: "check", label: "Check", type: "text", computed: check })
    ).toThrow()
    expect(() =>
      table({
        key: "check",
        label: "Check",
        type: "text",
        systemFilled: true,
        computed: { ...check, otherwise: "Valid" },
      })
    ).toThrow()
    expect(() =>
      table({
        key: "check",
        label: "Check",
        type: "text",
        systemFilled: true,
        computed: { ...check, filledOf: ["code", "missing"] },
      })
    ).toThrow()
  })

  it("takes large files with PDF thumbnails only on a file column for more than a picture or a PDF", () => {
    expect(() =>
      table({
        key: "render",
        label: "Render",
        type: "fileLink",
        accept: "image/png,image/tiff",
        large: true,
        pdfThumbnails: true,
      })
    ).not.toThrow()
    expect(() =>
      table({ key: "render", label: "Render", type: "text", large: true })
    ).toThrow()
    expect(() =>
      table({
        key: "render",
        label: "Render",
        type: "fileLink",
        picture: true,
        pdfThumbnails: true,
      })
    ).toThrow()
  })
})
