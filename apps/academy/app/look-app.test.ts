import { readFileSync } from "node:fs"

import { describe, expect, it } from "vitest"

const css = readFileSync(new URL("look-app.css", import.meta.url), "utf8")

// Every `display` the look gives, with the selector of the rule it stands in.
function displaysOf(sheet: string) {
  const found: { selector: string; value: string }[] = []
  const open: string[] = []
  let text = ""

  for (const sign of sheet.replaceAll(/\/\*[\s\S]*?\*\//g, "")) {
    if (sign === "{") {
      open.push(text.trim())
      text = ""
    } else if (sign === "}" || sign === ";") {
      const [name, value] = text.split(":").map((part) => part.trim())

      if (name === "display" && value) {
        found.push({ selector: open.at(-1)!, value })
      }

      if (sign === "}") {
        open.pop()
      }

      text = ""
    } else {
      text += sign
    }
  }

  return found
}

// The selectors of a rule, apart at the commas that are not inside brackets.
function eachOf(selector: string) {
  const all: string[] = []
  let depth = 0
  let one = ""

  for (const sign of selector) {
    depth += Number(sign === "(") - Number(sign === ")")

    if (sign === "," && depth === 0) {
      all.push(one.trim())
      one = ""
    } else {
      one += sign
    }
  }

  return [...all, one.trim()]
}

// What a selector styles, and what it is a child of: `.look-place > div` gives both.
const subjectOf = (selector: string) =>
  selector
    .replaceAll(/\s*>\s*/g, ">")
    .split(/\s+/)
    .at(-1)!

describe("the look of Academy's app", () => {
  // The rules stand outside the layers and win over every utility class. A `display` on a
  // shared part would so undo the `hidden` a page puts on it, as it did for an empty cell
  // of a card. The body of a page sheet, the button that opens the sidebar again and the
  // group around a head's chips take no class from a page, so nothing but the look hides
  // them. Nor do the words that are picked in a list.
  it("gives a display only to its own parts, never to a shared one a page may hide", () => {
    const own =
      /\.look-[a-z-]+|^\.page-sheet-body(\[data-flush="true"\])?$|^\.sidebar-reopen$|^\[data-slot="record-chips"\]$|^\.select-trigger>\[data-slot="select-value"\]/

    const shared = displaysOf(css)
      .filter(({ value }) => value !== "none")
      .flatMap(({ selector }) => eachOf(selector))
      .filter((selector) => !own.test(subjectOf(selector)))

    expect(shared).toEqual([])
  })

  // A card on a phone is laid out by the shared part, as every screen was built with it.
  // Room that the look takes from a cell, or a size it gives what is in one, broke a screen
  // nobody looked at each time: a chip as wide as the card, a date cut off at 320px.
  it("sizes nothing in a card of a table on a phone", () => {
    const start = css.indexOf("@container (max-width: 35.99rem)")
    const card = css.slice(start, css.indexOf("\n}\n", start))

    const given = [...card.matchAll(/^\s+([a-z-]+): [^;{]*;/gm)].map(
      ([, name]) => name
    )

    expect(card).toContain('[data-slot="data-table"]')
    // The edge of the card itself, and a button that ends with its words.
    expect(given).toEqual(["padding", "align-self"])
  })

  it("reads the sheet as it is written", () => {
    expect(displaysOf(css).length).toBeGreaterThan(20)
    expect(displaysOf("a { & b > c, d { display: grid; } }")).toEqual([
      { selector: "& b > c, d", value: "grid" },
    ])
    expect(subjectOf("& .look-place > div")).toBe(".look-place>div")
    expect(subjectOf("& .look-choices .segmented")).toBe(".segmented")
    expect(eachOf("& :is(.a, .b) c, & d")).toEqual(["& :is(.a, .b) c", "& d"])
  })
})
