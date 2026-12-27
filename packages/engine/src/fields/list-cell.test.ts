import { describe, expect, it } from "vitest"

import { itemLabel, letterOf, listItems, unmetListCell } from "./list-cell"
import type { ListColumn } from "./list-cell"

// SAFETY: the shape of a list column as defineTool accepts it.
const column = {
  key: "options",
  label: "Principles and Organs",
  type: "list",
  required: true,
  labels: "letters",
  itemName: "option",
  fields: [
    { key: "name", label: "Name", type: "text", required: true },
    { key: "picture", label: "Picture", type: "drawing" },
  ],
} as ListColumn

describe("a list cell", () => {
  it("labels items A, B, C after the row's cell, then AA past Z", () => {
    expect(itemLabel("2", 0)).toBe("2A")
    expect(itemLabel("2", 4)).toBe("2E")
    expect(letterOf(25)).toBe("Z")
    expect(letterOf(26)).toBe("AA")
    expect(letterOf(27)).toBe("AB")
  })

  it("reads only items, dropping parts that are neither text nor a drawing", () => {
    expect(listItems.parse("a")).toEqual([])
    expect(listItems.parse([{ name: "Hand", picture: 5 }])).toEqual([
      { name: "Hand" },
    ])
  })

  it("needs an item, and every item its required parts, naming each by its label", () => {
    expect(unmetListCell(column, [], "2")).toEqual(["Add at least one option"])
    expect(unmetListCell(column, [{ name: "A" }, { name: " " }], "2")).toEqual([
      "Option 2B needs a name",
    ])
    expect(unmetListCell(column, [{ name: "A" }], "2")).toEqual([])
  })
  it("needs its least number of filled items, and says so once", () => {
    const three = { ...column, leastItems: 3 }
    const items = (...names: string[]) => names.map((name) => ({ name }))

    for (const few of [items(), items("A", "B"), items("A", "B", " ")]) {
      expect(unmetListCell(three, few, "")).toEqual(["Add at least 3 options."])
    }

    expect(unmetListCell(three, items("A", "B", "C"), "")).toEqual([])
    expect(unmetListCell(three, items("A", "B", "C", ""), "")).toEqual([
      "Option D needs a name",
    ])
  })
})
