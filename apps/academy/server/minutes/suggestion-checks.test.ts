import type { JsonObject } from "@imhogen/engine/db/schema"
import { describe, expect, it } from "vitest"

import { rowLink, screenLink } from "@/lib/minutes/record-link"

import { checkedSuggestions } from "./suggestion-checks"
import type { AiSuggested } from "./suggestion-schema"
import {
  orderBy,
  punched,
  suggested,
  TRANSCRIPT,
  weigh,
} from "./testing-suggestions"

type Known = Parameters<typeof checkedSuggestions>[1]

const KOFI = "id-of-kofi"

const AMA = "id-of-ama"

const minutes = (change: JsonObject = {}): JsonObject => ({
  date: "2026-12-14",
  tasks: [
    {
      id: "ACT-01",
      action: "Order the drum bearing",
      assignee: KOFI,
      priority: "High",
      status: "Open",
    },
  ],
  ...change,
})

const spec = rowLink("02A-P1.6", "specifications", "DS-003")

const targets: Known["targets"] = [
  { link: screenLink("02A-P1.6"), name: "P1.6 Master Design Spec", path: "" },
  { link: spec, name: "P1.6 · DS-003", path: "" },
  { link: rowLink("a", "b", "DS-013"), name: "P1.6 · DS-013", path: "" },
  { link: rowLink("a", "b", "LP-001"), name: "P1.3 · LP-001", path: "" },
  { link: rowLink("c", "d", "LP-001"), name: "P1.4 · LP-001", path: "" },
]

const check = (given: AiSuggested[], change: Partial<Known> = {}) =>
  checkedSuggestions(
    { suggestions: given },
    {
      written: [TRANSCRIPT],
      personByKey: new Map([
        ["P1", KOFI],
        ["P2", AMA],
      ]),
      read: minutes(),
      now: minutes(),
      targets,
      earlier: [],
      ...change,
    }
  )

const cellsOf = (given: AiSuggested, change?: Partial<Known>) =>
  check([given], change).map(({ cells }) => cells)

describe("the example", () => {
  it("keeps the first three, and nothing nobody said or that is there", () => {
    expect(
      check([
        weigh,
        punched,
        orderBy,
        suggested({ text: "Paint the frame", quote: "Kofi paints the frame" }),
        suggested({
          text: "order the drum  bearing.",
          quote: "Order the bearing",
        }),
      ])
    ).toEqual([
      {
        tableKey: "tasks",
        rowId: null,
        cells: {
          action: "Weigh the drum",
          assignee: AMA,
          dueDate: "2026-12-18",
        },
        held: {},
        quote: "Ama will weigh the drum by 18 December",
      },
      {
        tableKey: "decisions",
        rowId: null,
        cells: { decision: "Use 2 mm punched sheet", why: "It is in stock" },
        held: {},
        quote: "We go with the 2 mm punched sheet",
      },
      {
        tableKey: "tasks",
        rowId: "ACT-01",
        cells: { dueDate: "2026-12-21" },
        held: { dueDate: "" },
        quote: "Order the bearing by Monday the 21st",
      },
    ])
  })

  it("leaves out a person whose key was not sent", () => {
    expect(cellsOf({ ...weigh, person: "P7" })).toEqual([
      { action: "Weigh the drum", dueDate: "2026-12-18" },
    ])
  })
})

describe("a quote", () => {
  it("is found whatever its capitals and spaces", () => {
    expect(
      check([{ ...weigh, quote: "AMA  will weigh\nthe drum" }])
    ).toHaveLength(1)
  })

  it.each(["", "  ", "…", "Ama weighs the drum", "drum by 18 December. Kofi"])(
    "%j drops the suggestion",
    (quote) => {
      expect(check([{ ...weigh, quote }])).toEqual([])
    }
  )

  it("is from one text, and not put together from two", () => {
    const written = ["Ama will weigh", "the drum"]

    expect(
      check([{ ...weigh, quote: "will weigh" }], { written })
    ).toHaveLength(1)
    expect(
      check([{ ...weigh, quote: "Ama will weigh the drum" }], { written })
    ).toEqual([])
  })
})

describe("a new row", () => {
  it.each([null, "", "   "])("without its first text %j is dropped", (text) => {
    expect(check([{ ...weigh, text }])).toEqual([])
    expect(check([{ ...punched, text }])).toEqual([])
    expect(check([{ ...punched, table: "parked", text }])).toEqual([])
  })

  it("may repeat a text of another table", () => {
    expect(
      check([{ ...punched, text: "Order the drum bearing" }])
    ).toHaveLength(1)
  })

  it.each([
    ["pending", 0],
    ["rejected", 0],
    ["accepted", 1],
    ["lapsed", 1],
  ] as const)("like one that is %s is kept %i times", (state, times) => {
    const earlier: Known["earlier"] = [
      {
        tableKey: "tasks",
        rowId: null,
        cells: { action: "weigh  the DRUM." },
        state,
      },
    ]

    expect(check([weigh], { earlier })).toHaveLength(times)
  })

  it("is kept once when one answer has it twice", () => {
    expect(check([weigh, { ...weigh, text: "Weigh the drum." }])).toHaveLength(
      1
    )
  })
})

describe("a change", () => {
  it("to an ID that is not in that table is dropped", () => {
    expect(check([{ ...orderBy, row: "ACT-09" }])).toEqual([])
    expect(check([{ ...orderBy, row: "" }])).toEqual([])
    expect(check([{ ...orderBy, table: "parked" }])).toEqual([])
  })

  it("to a row made or removed while the AI read is dropped", () => {
    expect(check([orderBy], { read: minutes({ tasks: [] }) })).toEqual([])
    expect(check([orderBy], { now: minutes({ tasks: [] }) })).toEqual([])
  })

  it("has only the cells that differ, and is dropped when none does", () => {
    const same = { person: "P1", priority: "High" }

    expect(cellsOf({ ...orderBy, ...same })).toEqual([
      { dueDate: "2026-12-21" },
    ])
    expect(check([{ ...orderBy, ...same, date: null }])).toEqual([])
  })

  it("never empties a cell", () => {
    expect(
      cellsOf({ ...orderBy, text: "", person: "P9", priority: "Urgent" })
    ).toEqual([{ dueDate: "2026-12-21" }])
  })

  it("keeps what the cell held when the AI read it", () => {
    const now = minutes({
      tasks: [{ id: "ACT-01", action: "Order it", dueDate: "2026-12-19" }],
    })

    expect(check([orderBy], { now })).toMatchObject([{ held: { dueDate: "" } }])
  })

  it.each([
    ["pending", 0],
    ["rejected", 0],
    ["accepted", 1],
  ] as const)("like one that is %s is kept %i times", (state, times) => {
    const earlier: Known["earlier"] = [
      {
        tableKey: "tasks",
        rowId: "ACT-01",
        cells: { dueDate: "2026-12-21" },
        state,
      },
    ]

    expect(check([orderBy], { earlier })).toHaveLength(times)
    expect(
      check([{ ...orderBy, date: "2026-12-22" }], { earlier })
    ).toHaveLength(1)
  })
})

describe("a value the app cannot check leaves its cell empty", () => {
  it.each([
    ["2026-12-14", "2026-12-14"],
    ["2026-12-13", undefined],
    ["2027-02-30", undefined],
    ["18 December", undefined],
    ["2026-12-18T10:00", undefined],
    ["", undefined],
  ])("date %j", (date, dueDate) => {
    expect(cellsOf({ ...weigh, date })[0]!.dueDate).toBe(dueDate)
  })

  it("takes any day while the meeting has none", () => {
    const now = minutes({ date: "" })

    expect(cellsOf({ ...weigh, date: "2020-01-01" }, { now })).toMatchObject([
      { dueDate: "2020-01-01" },
    ])
  })

  it.each([
    ["Low", "Low"],
    ["urgent", undefined],
    ["high", undefined],
  ])("priority %j", (priority, kept) => {
    expect(cellsOf({ ...weigh, priority })[0]!.priority).toBe(kept)
  })

  it.each([
    ["DS-003", spec],
    ["ds-003", spec],
    // It only ends like DS-013.
    ["S-013", undefined],
    ["DS-099", undefined],
    // Two records have it.
    ["LP-001", undefined],
  ])("record %j", (record, link) => {
    expect(cellsOf({ ...weigh, record })[0]!.link).toBe(link)
    expect(cellsOf({ ...punched, record })[0]!.link).toBe(link)
  })

  it("gives a table only cells it has", () => {
    const all = {
      reason: "It is in stock",
      record: "DS-003",
      person: "P2",
      date: "2026-12-18",
      priority: "Low",
    }

    const { quote } = weigh

    const keysIn = (table: AiSuggested["table"]) =>
      Object.keys(
        cellsOf(suggested({ ...all, table, text: "A bag", quote }))[0]!
      ).toSorted()

    expect(keysIn("decisions")).toEqual(["decision", "link", "why"])
    expect(keysIn("parked")).toEqual(["owner", "reason", "targetDate", "topic"])
    expect(keysIn("tasks")).toEqual([
      "action",
      "assignee",
      "dueDate",
      "link",
      "priority",
    ])
  })
})

describe("too much", () => {
  it("of a text drops the suggestion", () => {
    const longest = "a".repeat(1000)

    expect(check([{ ...punched, text: longest }])).toHaveLength(1)
    expect(check([{ ...punched, text: `${longest}a` }])).toEqual([])
    expect(check([{ ...punched, reason: `${longest}a` }])).toEqual([])
  })

  it("of a quote does too, so no transcript is ever stored", () => {
    const long = "drum ".repeat(300).trim()

    expect(check([{ ...weigh, quote: long }], { written: [long] })).toEqual([])
  })

  it("of suggestions keeps the first 30", () => {
    const many = Array.from({ length: 31 }, (_, index) => ({
      ...weigh,
      text: `Weigh drum ${index}`,
    }))

    const kept = check(many)

    expect(kept).toHaveLength(30)
    expect(kept.at(-1)!.cells.action).toBe("Weigh drum 29")
  })
})
