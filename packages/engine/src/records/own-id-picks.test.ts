import { describe, expect, it } from "vitest"

import "../testing/test-app"

import {
  ownIdPicksOf,
  tableProblems,
  withOwnRows,
  withPickedIds,
} from "../fields/own-rows"
import { sectionsOf } from "../pdf/record-document"
import { defineTool, type ToolInput } from "../tools/define-tool"
import { brokenIdPicks, registerTool } from "../tools/registry"

import { withGivenIds } from "./kept-ids"
import { unmetOptionsFrom } from "./options-from"

type Table = Extract<ToolInput["fields"][number], { type: "table" }>

const last = {
  key: "last",
  label: "Last",
  type: "number",
  systemFilled: true,
  hidden: true,
} as const

const materials: Table = {
  key: "materials",
  label: "Materials",
  type: "table",
  columns: [
    {
      key: "id",
      label: "Mat ID",
      type: "text",
      numbered: { prefix: "M-", digits: 2, keptIn: "last" },
    },
    { key: "name", label: "Name", type: "text", required: true },
  ],
}

const cases: Table = {
  key: "cases",
  label: "Cases",
  type: "table",
  columns: [
    { key: "part", label: "Part", type: "text" },
    {
      key: "material",
      label: "Material",
      type: "select",
      options: [],
      optionsFrom: [{ field: "materials", column: "id", describedBy: "name" }],
      storesId: true,
      required: true,
    },
  ],
}

const input: ToolInput = {
  id: "OWN-ID",
  name: "Cases",
  workbook: "book1",
  fields: [materials, last, cases],
}

const tool = defineTool(input)

registerTool(tool)

const caseTable = tool.fields.find(({ key }) => key === "cases")!

const values = {
  materials: [
    { id: "M-01", name: "Steel" },
    { id: "M-02", name: "Rubber" },
  ],
  last: 2,
  cases: [
    { part: "Shaft", material: "M-01" },
    { part: "Feet", material: "M-02" },
  ],
}

const optionsIn = (typed: typeof values, shown = typed) => {
  const field = withOwnRows(caseTable, typed, shown)
  const column = field.type === "table" ? field.columns[1] : undefined

  return column?.type === "select" ? column.options : []
}

const unmet = (payload: typeof values) =>
  // SAFETY: a list of the record's own rows reads nothing from the database.
  unmetOptionsFrom({} as Parameters<typeof unmetOptionsFrom>[0], {
    id: "record",
    projectId: "project",
    toolId: "OWN-ID",
    payload,
  })

const renamed = {
  ...values,
  materials: [{ id: "M-01", name: "Stainless steel" }, values.materials[1]!],
}

const removed = { ...values, materials: [values.materials[0]!] }

const gone = {
  field: "cases",
  row: 1,
  column: "material",
  message: "M-02 is not one of the options",
}

describe("one pick of another table of the same record, held by its ID", () => {
  it("lists each row by its ID and name, as they are typed", () => {
    expect(optionsIn(values)).toEqual(["M-01: Steel", "M-02: Rubber"])
    expect(optionsIn(renamed)[0]).toBe("M-01: Stainless steel")
  })

  it("survives a rename, and is refused once its row is removed", async () => {
    expect(tableProblems(tool.fields, renamed)).toEqual([])
    expect(await unmet(values)).toEqual([])
    expect(await unmet(renamed)).toEqual([])

    expect(tableProblems(tool.fields, removed)).toEqual([gone])
    expect(await unmet(removed)).toEqual([gone])
  })

  it("prints the ID and the name in the PDF", () => {
    const sections = sectionsOf(
      { ...tool, fields: tool.fields.map((each) => withOwnRows(each, values)) },
      values,
      new Map()
    )

    const table = sections.findLast((section) => section.kind === "table")

    expect(table?.kind === "table" && table.rows).toEqual([
      ["Shaft", "M-01: Steel"],
      ["Feet", "M-02: Rubber"],
    ])
  })

  it("offers a new row by the ID it shows, before its first save", () => {
    const typed = {
      ...values,
      materials: [...values.materials, { id: "new:7", name: "Brass" }],
    }

    const shown = {
      ...values,
      materials: [...values.materials, { id: "M-03", name: "Brass" }],
    }

    expect(optionsIn(typed)).toHaveLength(2)
    expect(optionsIn(typed, shown)[2]).toBe("M-03: Brass")
  })

  it("gives a pick of a new row the ID that row gets, whatever was added first", () => {
    const saved = withGivenIds("OWN-ID", values, {
      materials: [
        ...values.materials,
        { id: "new:9", name: "Brass" },
        { id: "new:8", name: "Copper" },
      ],
      cases: [
        { part: "Shaft", material: "new:9" },
        { part: "Feet", material: "new:8" },
        { part: "Guard", material: "M-01" },
        // Its row was removed before it was ever saved.
        { part: "Hopper", material: "new:5" },
      ],
    })

    expect(saved.materials).toMatchObject([
      { id: "M-01" },
      { id: "M-02" },
      { id: "M-04", name: "Brass" },
      { id: "M-03", name: "Copper" },
    ])
    expect(saved.cases).toEqual([
      { part: "Shaft", material: "M-04" },
      { part: "Feet", material: "M-03" },
      { part: "Guard", material: "M-01" },
      { part: "Hopper", material: "" },
    ])
  })

  it("changes only the cells that hold such a pick", () => {
    const picks = ownIdPicksOf(tool.fields)

    expect(picks).toEqual([
      { table: "cases", column: "material", of: ["materials"] },
    ])
    expect(
      withPickedIds(
        picks,
        "cases",
        [{ part: "new:1", material: "new:1" }, { part: "Feet" }],
        () => "M-09"
      )
    ).toEqual([{ part: "new:1", material: "M-09" }, { part: "Feet" }])
  })
})

describe("the definition", () => {
  const withMaterials = (changed: Table) => () =>
    defineTool({ ...input, id: "BAD", fields: [changed, last, cases] })

  it("works for a table that keeps its IDs", () => {
    expect(brokenIdPicks([tool])).toEqual([])
  })

  it("is refused for one that does not", () => {
    const [, name] = materials.columns

    expect(
      withMaterials({
        ...materials,
        columns: [
          { key: "id", label: "Mat ID", type: "text", numbered: true },
          name!,
        ],
      })
    ).toThrow("one that stores the ID its row keeps")
  })

  it("is refused for one pick that does not store the ID", () => {
    expect(() =>
      defineTool({
        ...input,
        id: "BAD",
        fields: [
          materials,
          last,
          {
            ...cases,
            columns: [
              {
                key: "material",
                label: "Material",
                type: "select",
                options: [],
                optionsFrom: [
                  { field: "materials", column: "id", describedBy: "name" },
                ],
              },
            ],
          },
        ],
      })
    ).toThrow("lists another table of the tool first")
  })
})
