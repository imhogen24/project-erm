import type { Column } from "@imhogen/engine/tools/define-tool"
import { renderToStaticMarkup } from "react-dom/server"
import { describe, expect, it } from "vitest"

import { MultiPickCell } from "@imhogen/ui/components/multi-pick-cell"

type Select = Extract<Column, { type: "select" }>

const nothing = () => undefined

const plain: Select = {
  key: "team",
  label: "Team",
  type: "select",
  required: false,
  options: ["Ama", "Kojo"],
  multiple: true,
}

const work: Select = {
  ...plain,
  options: ["A:one"],
  optionNames: { "A:one": "P1.6 Spec: Targets" },
  optionLinks: { "A:one": { href: "/tools/A?version=1", note: "version 1" } },
  optionsFromWork: "parts",
  showsNames: true,
  searchable: true,
  mostPicks: 10,
}

const drawn = (column: Select, value: string, disabled = true) =>
  renderToStaticMarkup(
    <MultiPickCell
      table=""
      column={column}
      id="cell"
      value={value}
      onChange={nothing}
      disabled={disabled}
      invalid={false}
    />
  )

describe("several picks of approved work", () => {
  it("read as links with their version, and nothing can be picked", () => {
    const html = drawn(work, "A:one")

    expect(html).toContain('href="/tools/A?version=1"')
    expect(html).toContain("P1.6 Spec: Targets</a>")
    expect(html).toContain("version 1")
    expect(html).not.toContain("<button")
  })

  it("read Removed once they are gone, and never their code", () => {
    const html = drawn(work, "B:made-up", false)

    expect(html).toContain("Removed")
    expect(html).not.toContain("made-up")
    expect(html).not.toContain("<a ")
  })
})

it("reads any other list of several picks as before", () => {
  const html = drawn(plain, "Ama, Esi", false)

  expect(html).toContain(">Ama<")
  expect(html).toContain(">Esi<")
  expect(html).not.toContain("Removed")
  expect(html).toContain("Change")
})
