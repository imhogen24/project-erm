import { expect, it } from "vitest"

import { defineApp } from "../app/app-definition"
import { testApp } from "../testing/test-app"

import { defineTool } from "./define-tool"

defineApp(testApp)

const screen = (rows: Record<string, string>[], onlyFixedRows?: true) =>
  defineTool({
    id: "P1.1",
    name: "Limits",
    workbook: "WB05",
    tier: "both",
    fields: [
      {
        key: "limits",
        label: "Limits",
        type: "table",
        ...(onlyFixedRows && { onlyFixedRows }),
        fixedRows: rows,
        columns: [
          { key: "id", label: "ID", type: "text" },
          { key: "owner", label: "Owner", type: "text", isShort: true },
          { key: "note", label: "Note", type: "text" },
        ],
      },
    ],
  })

const WRONG = /is known to be short/

it("takes a short text that every row of a table of only fixed rows gives", () => {
  expect(() =>
    screen(
      [
        { id: "1", owner: "PL" },
        { id: "2", owner: "AN" },
      ],
      true
    )
  ).not.toThrow()
})

it("refuses one a person types, in a fixed row or in one they add", () => {
  expect(() => screen([{ id: "1", owner: "PL" }, { id: "2" }], true)).toThrow(
    WRONG
  )
  expect(() => screen([{ id: "1", owner: "PL" }])).toThrow(WRONG)
})
