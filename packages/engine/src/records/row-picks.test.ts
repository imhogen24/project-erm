import { describe, expect, it } from "vitest"

import "../testing/test-app"

import { rowPicksOf } from "../fields/own-rows"
import { defineTool } from "../tools/define-tool"

import { withIdsGivenBy } from "./kept-ids"

const counter = (key: string) =>
  ({
    key,
    label: key,
    type: "number",
    systemFilled: true,
    hidden: true,
  }) as const

const idColumn = (prefix: string, keptIn: string) =>
  ({
    key: "id",
    label: "ID",
    type: "text",
    numbered: { prefix, digits: 2, keptIn },
  }) as const

// Specifications, the conflicts that name several of them, and stages that name the one
// before.
const tool = defineTool({
  id: "ROW-PICKS",
  name: "Row picks",
  tier: "both",
  workbook: "WB01",
  fields: [
    {
      key: "specs",
      label: "Specs",
      type: "table",
      columns: [
        idColumn("DS-", "lastSpec"),
        { key: "name", label: "Name", type: "text" },
      ],
    },
    {
      key: "conflicts",
      label: "Conflicts",
      type: "table",
      columns: [
        {
          key: "specs",
          label: "Specs",
          type: "select",
          options: [],
          multiple: true,
          optionsFrom: [{ field: "specs", column: "id", describedBy: "name" }],
        },
      ],
    },
    {
      key: "stages",
      label: "Stages",
      type: "table",
      columns: [
        idColumn("SID-", "lastStage"),
        { key: "name", label: "Name", type: "text" },
        {
          key: "previous",
          label: "Previous",
          type: "select",
          options: ["-"],
          optionsFromKeptRows: { describedBy: "name" },
        },
      ],
    },
    counter("lastSpec"),
    counter("lastStage"),
  ],
})

const stored = {
  specs: [{ id: "DS-01", name: "Mass" }],
  lastSpec: 4,
  stages: [{ id: "SID-01", name: "Load", previous: "-" }],
  lastStage: 1,
}

describe("picks that follow a new row to its ID", () => {
  it("moves only the new one among several picks of a cell", () => {
    const saved = withIdsGivenBy(tool, stored, {
      specs: [...stored.specs, { id: "new:1", name: "Speed" }],
      conflicts: [
        { specs: "new:1, DS-01, ER-002" },
        { specs: "DS-01,ER-002" },
        // Its row was never saved.
        { specs: "DS-01, new:9" },
      ],
    })

    expect(saved.conflicts).toEqual([
      { specs: "DS-05, DS-01, ER-002" },
      // As it was stored, to the comma.
      { specs: "DS-01,ER-002" },
      { specs: "DS-01" },
    ])
  })

  it("moves a pick of another row of the same table, before or after it", () => {
    const saved = withIdsGivenBy(tool, stored, {
      stages: [
        { id: "new:2", name: "Wash", previous: "new:1" },
        { id: "SID-01", name: "Load", previous: "-" },
        { id: "new:1", name: "Peel", previous: "SID-01" },
      ],
    })

    expect(saved.stages).toEqual([
      { id: "SID-03", name: "Wash", previous: "SID-02" },
      { id: "SID-01", name: "Load", previous: "-" },
      { id: "SID-02", name: "Peel", previous: "SID-01" },
    ])
  })

  it("names each column with the tables its picks are rows of", () => {
    expect(rowPicksOf(tool.fields)).toEqual([
      { table: "conflicts", column: "specs", of: ["specs"], isMultiple: true },
      {
        table: "stages",
        column: "previous",
        of: ["stages"],
        isMultiple: false,
      },
    ])
  })
})
