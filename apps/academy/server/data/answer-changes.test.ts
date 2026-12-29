import type { JsonObject } from "@imhogen/engine/db/schema"
import type { ToolInput } from "@imhogen/engine/tools/define-tool"
import { describe, expect, it } from "vitest"

import "@/lib/tools"

import { answerChanges } from "./answer-changes"
import { counter, idColumn, screenWith } from "./import-testing"

const FILE_ID = "0b9f7a52-6f0e-4b8e-9d57-3b1f0a4f1c11"

const OTHER_ID = "0b9f7a52-6f0e-4b8e-9d57-3b1f0a4f1c22"

const files = new Map([
  [FILE_ID, "old.pdf"],
  [OTHER_ID, "new.pdf"],
])

const changes = (
  field: ToolInput["fields"][number],
  before: JsonObject[string] | undefined,
  after: JsonObject[string] | undefined,
  ...others: ToolInput["fields"]
) => {
  const values = (value: typeof before): JsonObject =>
    value === undefined ? {} : { [field.key]: value }

  return answerChanges(screenWith(field, ...others), {
    before: { values: values(before), files },
    after: { values: values(after), files },
  }).flatMap((each) => each.changes)
}

const aim = { key: "aim", label: "Aim", type: "text" } as const

type OfScreen = ToolInput["fields"][number]

describe("a field with one value", () => {
  it("has the new value and what it was, as people read them", () => {
    expect(changes(aim, "Peel", "Grate")).toEqual([
      { cells: [{ now: "Grate", was: "Peel" }] },
    ])
    expect(changes(aim, "Peel", undefined)).toEqual([
      { cells: [{ now: "", was: "Peel" }] },
    ])
    expect(
      changes(
        { key: "due", label: "Due", type: "date" },
        undefined,
        "2027-01-04"
      )
    ).toEqual([{ cells: [{ now: "4 Jan 2027", was: "" }] }])
    expect(
      changes({ key: "ok", label: "OK", type: "boolean" }, true, false)
    ).toEqual([{ cells: [{ now: "No", was: "Yes" }] }])
  })

  it("is no change when it says the same", () => {
    expect(changes(aim, "Peel", "Peel")).toEqual([])
    expect(changes(aim, "", undefined)).toEqual([])
  })

  it("comes in the order of the screen, with its label", () => {
    const tool = screenWith(aim, { ...aim, key: "scope", label: "Scope" })

    expect(
      answerChanges(tool, {
        before: { values: {}, files },
        after: { values: { scope: "b", aim: "a" }, files },
      }).map(({ label }) => label)
    ).toEqual(["Aim", "Scope"])
  })
})

describe("a table whose rows keep their IDs", () => {
  const table: OfScreen = {
    key: "specs",
    label: "Specs",
    type: "table",
    columns: [
      idColumn("DS-", "last"),
      { key: "name", label: "Name", type: "text" },
      { key: "target", label: "Target", type: "number" },
    ],
  }

  const seen = (before: JsonObject[], after: JsonObject[]) =>
    changes(table, before, after, counter("last"))

  const [one, two, three] = [1, 2, 3].map((number) => ({
    id: `DS-0${number}`,
    name: `Spec ${number}`,
    target: number,
  }))

  it("has a changed row with only the cells that differ", () => {
    expect(seen([one!, two!], [one!, { ...two!, target: 9 }])).toEqual([
      { name: "DS-02", cells: [{ label: "Target", now: "9", was: "2" }] },
    ])
  })

  it("has a new row with its filled cells, and a removed one with those it had", () => {
    expect(seen([one!, two!], [two!, { id: "DS-03", name: "Mass" }])).toEqual([
      {
        name: "DS-01",
        note: "Removed",
        cells: [
          { label: "Name", now: "Spec 1" },
          { label: "Target", now: "1" },
        ],
      },
      {
        name: "DS-03",
        note: "New row",
        cells: [{ label: "Name", now: "Mass" }],
      },
    ])
  })

  it("counts only another order as one change", () => {
    expect(seen([one!, two!, three!], [three!, one!, two!])).toEqual([
      { note: "The rows are in another order", cells: [] },
    ])
    // A row taken out moves none of the others.
    expect(seen([one!, two!, three!], [two!, three!])).toHaveLength(1)
  })
})

describe("a table whose rows have no ID", () => {
  const table: OfScreen = {
    key: "notes",
    label: "Notes",
    type: "table",
    columns: [
      { key: "note", label: "Note", type: "text" },
      { key: "by", label: "By", type: "text" },
    ],
  }

  it("names a row by its place", () => {
    expect(
      changes(
        table,
        [{ note: "a" }, { note: "b" }],
        [{ note: "a" }, { note: "c" }, { note: "d" }]
      )
    ).toEqual([
      { name: "Row 2", cells: [{ label: "Note", now: "c", was: "b" }] },
      {
        name: "Row 3",
        note: "New row",
        cells: [{ label: "Note", now: "d" }],
      },
    ])
  })

  it("says nothing of empty rows, and of another order only that", () => {
    expect(changes(table, [{ note: "a" }, {}], [{ note: "a" }])).toEqual([])
    expect(changes(table, [{}, {}], undefined)).toEqual([])
    expect(
      changes(
        table,
        [{ note: "a" }, { note: "b" }],
        [{ note: "b" }, { note: "a" }]
      )
    ).toEqual([{ note: "The rows are in another order", cells: [] }])
  })
})

describe("fixed rows", () => {
  it("are compared by their place, without what they fix", () => {
    const table: OfScreen = {
      key: "steps",
      label: "Steps",
      type: "table",
      onlyFixedRows: true,
      fixedRows: [{ step: "Peel" }, { step: "Grate" }],
      columns: [
        { key: "step", label: "Step", type: "text" },
        {
          key: "done",
          label: "Done",
          type: "select",
          options: ["Yes", "No"],
          startsAs: "No",
        },
      ],
    }

    // Before anything is saved the screen shows them with their starting answers.
    expect(
      changes(table, undefined, [
        { step: "Peel", done: "No" },
        { step: "Grate", done: "Yes" },
      ])
    ).toEqual([
      { name: "Grate", cells: [{ label: "Done", now: "Yes", was: "No" }] },
    ])
  })
})

describe("a grid", () => {
  const grid: OfScreen = {
    key: "scores",
    label: "Scores",
    type: "itemGrid",
    itemName: "concept",
    rowName: { one: "criterion", many: "criteria" },
    itemsFrom: { field: "concepts", column: "id", describedBy: "name" },
    rows: { fixed: ["Safety", "Cost"] },
    before: [{ key: "why", label: "Why", type: "text" }],
    cells: [
      {
        key: "score",
        label: "Score",
        type: "number",
        min: 0,
        max: 4,
        decimals: 0,
      },
    ],
  }

  const concepts: OfScreen = {
    key: "concepts",
    label: "Concepts",
    type: "table",
    columns: [
      idColumn("C", "last"),
      { key: "name", label: "Name", type: "text" },
    ],
  }

  it("has one change for each row with a changed cell, under the item's name", () => {
    const tool = screenWith(concepts, grid, counter("last"))

    const values = (scores: JsonObject) => ({
      values: {
        concepts: [
          { id: "C01", name: "Drum" },
          { id: "C02", name: "Belt" },
        ],
        scores,
      },
      files,
    })

    expect(
      answerChanges(tool, {
        before: values({
          own: {},
          cells: { C01: { "1": { score: 1 }, "2": { score: 2 } } },
        }),
        after: values({
          own: { "1": { why: "Hands" } },
          cells: {
            C01: { "1": { score: 3 }, "2": { score: 2 } },
            C02: { "1": { score: 4 } },
          },
        }),
      })
    ).toEqual([
      {
        field: "scores",
        label: "Scores",
        changes: [
          {
            name: "Safety",
            cells: [
              { label: "Why", now: "Hands", was: "" },
              { under: "C01 Drum", label: "Score", now: "3", was: "1" },
              { under: "C02 Belt", label: "Score", now: "4", was: "" },
            ],
          },
        ],
      },
    ])
  })
})

describe("a checklist and a list", () => {
  it("has each item of a checklist that changed, as one change", () => {
    expect(
      changes(
        {
          key: "done",
          label: "Done",
          type: "checklist",
          items: ["Drawn", "Checked", "Signed"],
        },
        { Drawn: true, Checked: false },
        { Drawn: true, Checked: true, Signed: false }
      )
    ).toEqual([
      {
        cells: [
          { label: "Checked", now: "Yes", was: "No" },
          { label: "Signed", now: "No", was: "" },
        ],
      },
    ])
  })

  it("has the items of a list as cells of their row", () => {
    expect(
      changes(
        {
          key: "matrix",
          label: "Matrix",
          type: "table",
          columns: [
            { key: "name", label: "Function", type: "text" },
            {
              key: "options",
              label: "Options",
              type: "list",
              labels: "letters",
              itemName: "option",
              fields: [
                { key: "text", label: "Solution", type: "text" },
                { key: "picture", label: "Picture", type: "drawing" },
              ],
            },
          ],
        },
        [{ name: "Peel", options: [{ text: "Drum" }, { text: "Belt" }] }],
        [
          {
            name: "Peel",
            options: [
              { text: "Drum" },
              {
                text: "Knife",
                picture: {
                  scene: `file:${FILE_ID}`,
                  image: `file:${OTHER_ID}`,
                },
              },
            ],
          },
        ]
      )
    ).toEqual([
      {
        name: "Row 1",
        cells: [
          { label: "Options, B", now: "Knife", was: "Belt" },
          { label: "Options, B, Picture", now: "Added: new.pdf" },
        ],
      },
    ])
  })
})

describe("a file or a drawing", () => {
  const slides = { key: "slides", label: "Slides", type: "fileLink" } as const

  const [old, now] = [`file:${FILE_ID}`, `file:${OTHER_ID}`]

  it("was added, replaced or removed, with its name when there is one", () => {
    expect(changes(slides, undefined, now)).toEqual([
      { note: "Added", cells: [{ now: "new.pdf" }] },
    ])
    expect(changes(slides, old, now)).toEqual([
      { note: "Replaced", cells: [{ now: "new.pdf" }] },
    ])
    expect(changes(slides, old, undefined)).toEqual([
      { note: "Removed", cells: [{ now: "old.pdf" }] },
    ])
    expect(
      changes({ key: "sketch", label: "Sketch", type: "drawing" }, undefined, {
        scene: old,
        image: "file:0b9f7a52-6f0e-4b8e-9d57-3b1f0a4f1c33",
      })
    ).toEqual([{ note: "Added", cells: [] }])
  })
})
