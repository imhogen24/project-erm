import type { JsonObject } from "@imhogen/engine/db/schema"
import { withGivenIds } from "@imhogen/engine/records/kept-ids"
import { getTool } from "@imhogen/engine/tools/registry"
import { describe, expect, it } from "vitest"

import { tableOf } from "@/lib/gate"
import "@/lib/tools"

import { answersOver, reasons, TWICE } from "./import-answers"
import { counter, exportOf, idColumn, screenWith } from "./import-testing"

const FILE_ID = "0b9f7a52-6f0e-4b8e-9d57-3b1f0a4f1c11"

const OTHER_ID = "0b9f7a52-6f0e-4b8e-9d57-3b1f0a4f1c22"

type Tool = ReturnType<typeof screenWith>

function load(
  tool: Tool,
  values: JsonObject,
  file: ReturnType<typeof exportOf>,
  {
    live = {},
    uploads = [],
  }: { live?: JsonObject; uploads?: [string, string][] } = {}
) {
  return answersOver({
    tool,
    current: { values, live },
    file,
    uploads: new Map(uploads),
  })
}

const withPayload = (
  tool: Tool,
  payload: JsonObject,
  named = exportOf(tool, {}).fields
) => ({ fields: named, payload })

const texts = screenWith(
  { key: "aim", label: "Aim", type: "longText" },
  { key: "mass", label: "Mass", type: "number" },
  { key: "from", label: "From", type: "text", systemFilled: true },
  {
    key: "done",
    label: "Done",
    type: "checklist",
    items: ["Drawn", "Checked"],
  }
)

describe("what the file speaks about", () => {
  const now = {
    aim: "Peel",
    mass: 12,
    done: { Drawn: true, Checked: true },
  }

  it("takes its value, empties what it only names, and leaves the rest", () => {
    const fields = exportOf(texts, {}).fields

    expect(
      load(texts, now, withPayload(texts, { aim: "Grate" })).values
    ).toEqual({ aim: "Grate" })
    expect(
      load(
        texts,
        now,
        withPayload(
          texts,
          { aim: "Grate" },
          fields.filter(({ key }) => key === "aim")
        )
      ).values
    ).toEqual({ ...now, aim: "Grate" })
  })

  it("does the same for each item of a checklist", () => {
    const loaded = (columns?: { key: string; label: string; type: string }[]) =>
      load(texts, now, {
        fields: [{ key: "done", label: "Done", type: "checklist", columns }],
        payload: { done: { Drawn: false, Painted: true } },
      })

    expect(loaded().values.done).toEqual({ Drawn: false, Checked: true })
    expect(
      loaded([{ key: "Checked", label: "Checked", type: "boolean" }]).values
        .done
    ).toEqual({ Drawn: false })
    expect(loaded().notTaken).toEqual([
      { answer: "Done, Painted", why: reasons.noField },
    ])
  })

  it("names what is no field of the screen, by its label in the file", () => {
    const { values, notTaken } = load(texts, now, {
      fields: [{ key: "old", label: "Old answer", type: "text" }],
      payload: { old: "x", gone: 1 },
    })

    expect(values).toEqual(now)
    expect(notTaken).toEqual([
      { answer: "Old answer", why: "This screen has no such field." },
      { answer: "gone", why: "This screen has no such field." },
    ])
  })

  it("leaves a wrong type for the check to refuse", () => {
    expect(
      load(texts, now, withPayload(texts, { aim: 5, mass: "heavy", done: "x" }))
        .values
    ).toEqual({ aim: 5, mass: "heavy", done: "x" })
  })
})

describe("what only the app fills in", () => {
  it("says nothing of the same value, and names another", () => {
    const loaded = (from: string) =>
      load(texts, { from: "P1" }, withPayload(texts, { from }), {
        live: { from: "P1, version 2" },
      })

    expect(loaded("P1").notTaken).toEqual([])
    expect(loaded("P1, version 2").notTaken).toEqual([])
    expect(loaded("P7")).toMatchObject({
      values: {},
      notTaken: [{ answer: "From", why: "The app fills this in." }],
    })
  })

  const table = screenWith(
    {
      key: "steps",
      label: "Steps",
      type: "table",
      onlyFixedRows: true,
      fixedRows: [{ step: "Peel" }, { step: "Grate" }],
      columns: [
        { key: "sn", label: "SN", type: "text", numbered: true },
        { key: "step", label: "Step", type: "text" },
        { key: "minutes", label: "Minutes", type: "number" },
        { key: "rate", label: "Rate", type: "text", systemFilled: true },
      ],
    },
    {
      key: "guide",
      label: "Guide",
      type: "table",
      readOnly: true,
      systemFilled: true,
      columns: [{ key: "word", label: "Word", type: "text" }],
    }
  )

  const now = {
    steps: [
      { step: "Peel", minutes: 4 },
      { step: "Grate", minutes: 9 },
    ],
  }

  const live = {
    steps: [{ rate: "15 / h" }, { rate: "6 / h" }],
    guide: [{ word: "Drum" }],
  }

  it("keeps fixed cells, row numbers and worked-out cells", () => {
    const { values, notTaken } = load(
      table,
      now,
      withPayload(table, {
        steps: [
          { sn: "1", step: "Peel", minutes: 5, rate: "15 / h" },
          { sn: "7", step: "Wash", minutes: 9, rate: "99 / h" },
        ],
        guide: [{ word: "Belt" }],
      }),
      { live }
    )

    expect(values).toEqual({
      steps: [
        { step: "Peel", minutes: 5 },
        { step: "Grate", minutes: 9 },
      ],
    })
    expect(notTaken.map(({ answer }) => answer)).toEqual([
      "Steps, Grate, SN",
      "Steps, Grate, Step",
      "Steps, Grate, Rate",
      "Guide",
    ])
    expect(new Set(notTaken.map(({ why }) => why))).toEqual(
      new Set(["The app fills this in."])
    )
  })

  it("matches fixed rows by their place, and starts them on what they fix", () => {
    const file = withPayload(table, {
      steps: [
        { step: "Peel", minutes: 1 },
        { step: "Grate", minutes: 2 },
      ],
    })

    expect(load(table, {}, file).values.steps).toEqual([
      { step: "Peel", minutes: 1 },
      { step: "Grate", minutes: 2 },
    ])
  })
})

const specs = getTool("02A-P1.6")!

const row = (id: string, cells: JsonObject = {}): JsonObject => ({
  id,
  property: "Pr1 Function",
  parameter: `About ${id}`,
  ...cells,
})

// The highest ID ever given is DS-021, and DS-009 was removed.
const now: JsonObject = {
  specifications: [row("DS-001"), row("DS-017"), row("DS-018")],
  conflicts: [{ specs: "DS-001, DS-017", impact: "High" }],
  lastSpecification: 21,
}

const saved = (tool: Tool, stored: JsonObject, values: JsonObject) =>
  withGivenIds(tool.id, stored, values)

describe("rows with an ID that stays", () => {
  const file = exportOf(specs, now)

  const loaded = (payload: JsonObject) =>
    load(specs, now, {
      ...file,
      payload: { ...file.payload, ...payload },
    })

  it("finds a row by its ID, wherever it is", () => {
    const { values } = loaded({
      specifications: [row("DS-018"), row("DS-001", { unit: "kg" })],
    })

    expect(saved(specs, now, values).specifications).toEqual([
      row("DS-018"),
      row("DS-001", { unit: "kg" }),
    ])
  })

  it("gives a row without an ID, and one that was removed, the next number", () => {
    const { values, errors } = loaded({
      specifications: [
        ...tableOf(now, "specifications"),
        { parameter: "New" },
        row("DS-009"),
      ],
      conflicts: [{ specs: "DS-009, DS-017" }, { specs: "DS-008,ER-002" }],
    })

    const after = saved(specs, now, values)

    expect(errors).toEqual([])
    expect(tableOf(after, "specifications").map(({ id }) => id)).toEqual([
      "DS-001",
      "DS-017",
      "DS-018",
      "DS-022",
      "DS-023",
    ])
    expect(after.conflicts).toMatchObject([
      { specs: "DS-023, DS-017" },
      // A pick of a row that is gone may stay in a draft.
      { specs: "DS-008,ER-002" },
    ])
  })

  it("removes every row when the table is only named, and none when it is not", () => {
    const { conflicts } = file.payload
    const rest = { conflicts: conflicts! }
    const named = file.fields
    const unnamed = named.filter(({ key }) => key !== "specifications")

    expect(
      load(specs, now, { fields: named, payload: rest }).values.specifications
    ).toBeUndefined()
    expect(
      load(specs, now, { fields: unnamed, payload: rest }).values.specifications
    ).toEqual(now.specifications)
  })

  it("leaves a cell that the file does not speak about", () => {
    const { values } = load(specs, now, {
      fields: [
        {
          key: "specifications",
          label: "",
          type: "table",
          columns: [{ key: "parameter", label: "", type: "text" }],
        },
      ],
      payload: { specifications: [{ id: "DS-001", unit: "kg" }] },
    })

    expect(values.specifications).toEqual([
      // Its parameter is named and empty, its property is neither.
      { id: "DS-001", property: "Pr1 Function", unit: "kg" },
    ])
  })

  it("refuses the same ID twice, also one that is new", () => {
    const { errors } = loaded({
      specifications: [row("DS-001"), row("DS-001"), row("X"), row("X")],
    })

    expect(errors).toEqual(
      [1, 3].map((place) => ({
        field: "specifications",
        row: place,
        column: "id",
        message: TWICE,
      }))
    )
    expect(TWICE).toBe("This ID is in the file twice.")
  })

  it("never takes a stand-in in the file for one of its own", () => {
    const { values, notTaken } = loaded({
      specifications: [{ parameter: "One" }, row("new:1")],
      conflicts: [{ specs: "new:1" }, { specs: "new:2, DS-017" }],
    })

    expect(saved(specs, now, values).conflicts).toMatchObject([
      { specs: "DS-023" },
      { specs: "DS-017" },
    ])
    expect(notTaken).toEqual([
      {
        answer:
          "Requirement conflict & trade-off log, Row 2, Conflicting Specs, new:2",
        why: "This row is no longer there.",
      },
    ])
  })

  it("names a cell the row's choice does not use", () => {
    const { values, notTaken } = loaded({
      specifications: [
        row("DS-001", { comparison: "At least", target: 5, upTo: 9 }),
      ],
    })

    expect(tableOf(values, "specifications")[0]).not.toHaveProperty("upTo")
    expect(notTaken).toEqual([
      {
        answer: "Master design specification, DS-001, Up to",
        why: reasons.notUsed,
      },
    ])
  })
})

describe("picks that follow a row to its new ID", () => {
  it("moves the Parent FID of an evoked function", () => {
    const tool = getTool("02B-P3b")!

    const stored = withGivenIds(tool.id, undefined, {
      functions: [{ name: "Peel tuber" }, { name: "Grate tuber" }],
      evokedFunctions: [{ name: "Turn drum", parents: "" }],
    })

    const [first, second] = tableOf(stored, "functions")

    const before = {
      ...stored,
      functions: [second!],
    }

    const { values } = load(
      tool,
      before,
      exportOf(tool, {
        ...stored,
        evokedFunctions: [
          {
            ...tableOf(stored, "evokedFunctions")[0],
            parents: `${String(first!.id)}, ${String(second!.id)}`,
          },
        ],
      })
    )

    const after = saved(tool, before, values)
    const [back, stays] = tableOf(after, "functions")

    expect(back!.id).not.toBe(first!.id)
    expect(stays!.id).toBe(second!.id)
    expect(tableOf(after, "evokedFunctions")[0]!.parents).toBe(
      `${String(back!.id)}, ${String(stays!.id)}`
    )
  })

  it("moves Prev SID, a pick of a row of its own table", () => {
    const tool = getTool("02B-P3a")!

    const stored = withGivenIds(tool.id, undefined, {
      stages: [
        { stage: "Load", previous: "-" },
        { stage: "Peel", previous: "SID-01", next: "-" },
      ],
    })

    const [load1, peel] = tableOf(stored, "stages")

    const before = { ...stored, stages: [peel!] }
    const { values } = load(tool, before, exportOf(tool, stored))
    const after = tableOf(saved(tool, before, values), "stages")

    expect(after[0]!.id).not.toBe(load1!.id)
    expect(after[1]).toMatchObject({
      id: peel!.id,
      previous: after[0]!.id,
      next: "-",
    })
  })

  it("moves a single pick of a table of the same screen", () => {
    const tool = getTool("02D-P4.1")!

    const stored = withGivenIds(tool.id, undefined, {
      materials: [{ material: "AISI 304" }, { material: "S275" }],
      cases: [{ material: "MAT-01" }, { material: "MAT-02" }],
    })

    const [first, second] = tableOf(stored, "materials")

    const before = { ...stored, materials: [second!] }

    const file = exportOf(tool, {
      ...stored,
      cases: tableOf(stored, "cases").map((each, index) => ({
        ...each,
        material: [first!, second!][index]!.id!,
      })),
    })

    const after = saved(tool, before, load(tool, before, file).values)
    const [back] = tableOf(after, "materials")

    expect(back!.id).not.toBe(first!.id)
    expect(tableOf(after, "cases").map(({ material }) => material)).toEqual([
      back!.id,
      second!.id,
    ])
  })
})

describe("rows that follow another screen", () => {
  const tool = screenWith({
    key: "results",
    label: "Results",
    type: "table",
    rowsFrom: { tool: "02A-P1.6", field: "specifications", keyedBy: "id" },
    columns: [
      { key: "id", label: "Case", type: "text", systemFilled: true },
      { key: "stress", label: "Stress", type: "number" },
    ],
  })

  const values = {
    results: [
      { id: "SIM-01", stress: 10 },
      { id: "SIM-02", stress: 20 },
    ],
  }

  it("finds each by its key, keeps those left out, and names one that is gone", () => {
    const loaded = load(
      tool,
      values,
      withPayload(tool, {
        results: [
          { id: "SIM-02", stress: 25 },
          { id: "SIM-09", stress: 1 },
        ],
      })
    )

    expect(loaded.values).toEqual({
      results: [
        { id: "SIM-01", stress: 10 },
        { id: "SIM-02", stress: 25 },
      ],
    })
    expect(loaded.notTaken).toEqual([
      { answer: "Results, SIM-09", why: "This row is no longer there." },
    ])
  })

  it("refuses the same key twice, and empties a table that is only named", () => {
    expect(
      load(
        tool,
        values,
        withPayload(tool, {
          results: [
            { id: "SIM-02", stress: 25 },
            { id: "SIM-02", stress: 26 },
          ],
        })
      ).errors
    ).toMatchObject([{ row: 1, column: "id", message: TWICE }])
    expect(load(tool, values, withPayload(tool, {})).values).toEqual({
      results: [{ id: "SIM-01" }, { id: "SIM-02" }],
    })
  })
})

describe("any other table", () => {
  const tool = screenWith({
    key: "notes",
    label: "Notes",
    type: "table",
    columns: [
      { key: "note", label: "Note", type: "text" },
      { key: "by", label: "By", type: "text" },
    ],
  })

  it("matches equal rows first, then what is between them by place", () => {
    const { values } = load(
      tool,
      {
        notes: [
          { note: "a", by: "Ama" },
          { note: "b", by: "Esi" },
          { note: "c", by: "Yaw" },
        ],
      },
      {
        fields: [{ key: "notes", label: "Notes", type: "table" }],
        payload: { notes: [{ note: "new" }, { note: "b" }, { note: "c2" }] },
      }
    )

    // `by` is not in the file, so it stays with the row that was matched.
    expect(values.notes).toEqual([
      { note: "new", by: "Ama" },
      { note: "b", by: "Esi" },
      { note: "c2", by: "Yaw" },
    ])
  })
})

describe("grids", () => {
  const tool = screenWith(
    {
      key: "concepts",
      label: "Concepts",
      type: "table",
      columns: [
        idColumn("C", "last"),
        { key: "name", label: "Name", type: "text" },
      ],
    },
    {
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
        { key: "total", label: "Total", type: "worked" },
      ],
    },
    counter("last")
  )

  const held: JsonObject = {
    concepts: [{ id: "C02", name: "Belt" }],
    scores: {
      own: { "1": { why: "Hands" } },
      cells: { C02: { "1": { score: 2 }, "2": { score: 3 } } },
    },
    last: 2,
  }

  it("empties a cell the file leaves out, and keeps all when it says nothing", () => {
    const scores = { cells: { C02: { "1": { score: 4 } } } }
    const { fields } = exportOf(tool, held)

    expect(
      load(tool, held, withPayload(tool, { scores }, fields)).values.scores
    ).toEqual({ own: {}, cells: { C02: { "1": { score: 4 } } } })
    expect(
      load(tool, held, withPayload(tool, { scores }, [])).values.scores
    ).toEqual({
      own: { "1": { why: "Hands" } },
      cells: { C02: { "1": { score: 4 }, "2": { score: 3 } } },
    })
  })

  it("puts the answers of a new item under the place of its row", () => {
    const { values, named } = load(
      tool,
      held,
      withPayload(tool, {
        concepts: [
          { id: "C02", name: "Belt" },
          { id: "C01", name: "Drum" },
        ],
        scores: { cells: { C01: { "2": { score: 1 } } } },
      })
    )

    expect(values.scores).toEqual({
      own: {},
      cells: { "#1": { "2": { score: 1 } } },
    })
    // A mistake is named by the ID the file has.
    expect(named.scores).toMatchObject({ cells: { C01: {} } })
  })

  it("follows a new row to its ID when it is saved", () => {
    const real = getTool("04D-P4.2")!

    const stored = withGivenIds(real.id, undefined, {
      alternatives: [{ name: "Drum" }, { name: "Belt" }],
    })

    const [drum, belt] = tableOf(stored, "alternatives")
    const cells = { [String(drum!.id)]: { "CR-01": { value: 7 } } }
    const cell = real.fields.find(({ key }) => key === "rawData")!

    const shown = {
      ...real,
      fields: real.fields.map((field) =>
        field.key === cell.key && field.type === "itemGrid"
          ? {
              ...field,
              sources: {
                items: [],
                rows: [{ id: "CR-01", texts: {}, options: [] }],
              },
            }
          : field
      ),
    }

    const before = { ...stored, alternatives: [belt!] }

    const { values } = load(
      shown,
      before,
      exportOf(shown, { ...stored, rawData: { own: {}, cells } })
    )

    const after = saved(real, before, values)
    const id = String(tableOf(after, "alternatives")[0]!.id)

    expect(id).not.toBe(drum!.id)
    expect(after.rawData).toMatchObject({
      cells: { [id]: { "CR-01": { value: 7 } } },
    })
  })

  it("names an item or a row that is gone, and what the app works out", () => {
    const { values, notTaken } = load(
      tool,
      held,
      withPayload(tool, {
        concepts: held.concepts!,
        scores: {
          own: { "9": { why: "x" } },
          cells: {
            C07: { "1": { score: 1 } },
            C02: { "1": { score: 2, total: 9, bonus: 1 } },
          },
        },
      })
    )

    expect(values.scores).toEqual({
      own: {},
      cells: { C02: { "1": { score: 2 } } },
    })
    expect(notTaken).toEqual([
      { answer: "Scores, 9", why: reasons.goneRow },
      { answer: "Scores, C07", why: reasons.goneRow },
      { answer: "Scores, bonus", why: reasons.noField },
      { answer: "Scores, Safety, C02 Total", why: reasons.appFills },
    ])
  })
})

describe("files and drawings", () => {
  const tool = screenWith(
    { key: "slides", label: "Slides", type: "fileLink", pdfOnly: true },
    { key: "sketch", label: "Sketch", type: "drawing" },
    {
      key: "parts",
      label: "Parts",
      type: "table",
      columns: [
        { key: "name", label: "Name", type: "text" },
        { key: "photo", label: "Photo", type: "fileLink" },
      ],
    }
  )

  const link = `file:${FILE_ID}`

  const uploads: [string, string][] = [[FILE_ID, "application/pdf"]]

  it("takes an upload of the project of a type the field accepts", () => {
    expect(
      load(tool, {}, withPayload(tool, { slides: link }), { uploads })
    ).toMatchObject({ values: { slides: link }, notTaken: [] })
  })

  it("keeps what is there for one of another project, and names it", () => {
    const before = { slides: `file:${OTHER_ID}` }

    expect(
      load(tool, before, withPayload(tool, { slides: link }))
    ).toMatchObject({
      values: before,
      notTaken: [
        {
          answer: "Slides",
          why: "This file was not uploaded to this project.",
        },
      ],
    })
    // The one it has already is never asked for again.
    expect(load(tool, before, withPayload(tool, before))).toMatchObject({
      values: before,
      notTaken: [],
    })
  })

  it("names one of a wrong type, and leaves it empty in a new row", () => {
    expect(
      load(
        tool,
        {},
        withPayload(tool, {
          slides: link,
          parts: [
            { name: "Drum", photo: `file:${OTHER_ID}` },
            { name: "Belt", photo: "https://example.com/belt.png" },
          ],
        }),
        { uploads: [[FILE_ID, "image/png"]] }
      )
    ).toMatchObject({
      values: {
        parts: [
          { name: "Drum" },
          { name: "Belt", photo: "https://example.com/belt.png" },
        ],
      },
      notTaken: [
        { answer: "Slides", why: reasons.wrongFile },
        { answer: "Parts, Row 1, Photo", why: reasons.notUploaded },
      ],
    })
  })

  it("takes a drawing only with both of its files", () => {
    const sketch = { scene: link, image: `file:${OTHER_ID}` }
    const file = withPayload(tool, { sketch })

    expect(
      load(tool, {}, file, {
        uploads: [
          [FILE_ID, "application/json"],
          [OTHER_ID, "image/png"],
        ],
      }).values
    ).toEqual({ sketch })
    expect(
      load(tool, {}, file, { uploads: [[FILE_ID, "application/json"]] })
    ).toMatchObject({
      values: {},
      notTaken: [{ answer: "Sketch", why: reasons.notUploaded }],
    })
  })
})
