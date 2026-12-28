import { describe, expect, it } from "vitest"

import "../testing/test-app"

import { idAtPlace, itemGridsOf } from "../fields/item-grid"
import { keptColumnsOf, waitingId } from "../fields/kept-ids"
import { defineTool } from "../tools/define-tool"
import { idsGivenBy, withIdsGivenBy } from "./kept-ids"

// A grid whose rows come from a kept-ID table on the same screen and whose columns come
// from a table on another screen, such as Readings on Academy's 04G-P7.4.
const tool = defineTool({
  id: "MIXED-GRID",
  name: "Mixed Grid",
  workbook: "wb01",
  tier: "both",
  fields: [
    {
      key: "trials",
      label: "Trials",
      type: "table",
      required: true,
      columns: [
        {
          key: "id",
          label: "Trial ID",
          type: "text",
          numbered: { prefix: "TRL-", digits: 2, keptIn: "lastTrial" },
        },
        { key: "scenario", label: "Scenario", type: "text", required: true },
      ],
    },
    {
      key: "lastTrial",
      label: "Last trial",
      type: "number",
      systemFilled: true,
      hidden: true,
    },
    {
      key: "readings",
      label: "Readings",
      type: "itemGrid",
      itemsFrom: {
        tool: "OTHER",
        field: "criteria",
        column: "id",
        describedBy: "criterion",
      },
      itemName: "criterion",
      rowName: { one: "trial", many: "trials" },
      rows: {
        from: {
          field: "trials",
          column: "id",
          shows: [{ key: "id", label: "Trial ID" }],
        },
      },
      cells: [
        {
          key: "value",
          label: "Reading",
          type: "number",
          min: 0,
          max: 1000,
          decimals: 2,
        },
      ],
    },
  ],
})

describe("a grid with rows of its own screen and columns of another", () => {
  it("keeps readings typed for a new unsaved trial under its given ID after save", () => {
    expect(keptColumnsOf(tool.fields)).toHaveLength(1)
    expect(itemGridsOf(tool.fields)).toHaveLength(1)

    const stored = withIdsGivenBy(tool, undefined, {
      trials: [{ scenario: "Baseline" }],
      readings: {
        own: {},
        cells: {
          "DEM-01": { [idAtPlace(0)]: { value: 139.5 } },
          "DEM-02": { [idAtPlace(0)]: { value: 11.8 } },
        },
      },
    })

    expect(stored.trials).toEqual([{ id: "TRL-01", scenario: "Baseline" }])
    expect(stored.readings).toEqual({
      own: {},
      cells: {
        "DEM-01": { "TRL-01": { value: 139.5 } },
        "DEM-02": { "TRL-01": { value: 11.8 } },
      },
    })

    // Adding a second unsaved trial with readings before its first save.
    const next = withIdsGivenBy(tool, stored, {
      trials: [
        { id: "TRL-01", scenario: "Baseline" },
        { id: waitingId(), scenario: "Cloud drop" },
      ],
      readings: {
        own: {},
        cells: {
          "DEM-01": {
            "TRL-01": { value: 139.5 },
            [idAtPlace(1)]: { value: 137.2 },
          },
          "DEM-02": {
            "TRL-01": { value: 11.8 },
            [idAtPlace(1)]: { value: 12.1 },
          },
        },
      },
    })

    expect(idsGivenBy(tool, next)).toEqual({ trials: ["TRL-01", "TRL-02"] })
    expect(next.readings).toEqual({
      own: {},
      cells: {
        "DEM-01": {
          "TRL-01": { value: 139.5 },
          "TRL-02": { value: 137.2 },
        },
        "DEM-02": {
          "TRL-01": { value: 11.8 },
          "TRL-02": { value: 12.1 },
        },
      },
    })
  })
})
