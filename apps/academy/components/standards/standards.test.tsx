// eslint-disable-next-line no-restricted-imports -- React's own, not the app's server/
import { renderToStaticMarkup } from "react-dom/server"
import { describe, expect, it } from "vitest"

import { StandardDetail } from "@/components/standards/standard-detail"
import { StandardsList } from "@/components/standards/standards-list"
import type { OwnStandards } from "@/lib/own-standards"
import type { Standard } from "@/lib/standards"

const nothing = () => undefined

const empty: Standard = {
  key: "iso-1",
  kind: "standard",
  code: "ISO 1",
  name: "First",
  usedFor: "Guards",
}

const written: Standard = {
  ...empty,
  key: "way-2",
  kind: "method",
  name: "Second",
  text: "One <b>bold</b> line.\n\nAnother.",
}

const detail = (entry: Standard) =>
  renderToStaticMarkup(<StandardDetail entry={entry} onBack={nothing} />)

const list = (entries: Standard[], own?: OwnStandards, search = "") =>
  renderToStaticMarkup(
    <StandardsList
      entries={entries}
      own={own}
      search={search}
      show="All"
      scrollRef={{ current: 0 }}
      onSearch={nothing}
      onShow={nothing}
      onOpen={nothing}
    />
  )

const NOT_WRITTEN = "The text for this entry is not written yet."

describe("an entry", () => {
  it("shows its text as paragraphs, plain, with no Placeholder", () => {
    const page = detail(written)

    expect(page).toMatch(
      /<p[^>]*>One &lt;b&gt;bold&lt;\/b&gt; line\.<\/p><p[^>]*>Another\.<\/p>/
    )
    expect(page).toContain("Method")
    expect(page).not.toContain("Placeholder")
    expect(page).not.toContain(NOT_WRITTEN)
  })

  it("without a text says so", () => {
    const page = detail(empty)

    expect(page).toContain("Placeholder")
    expect(page).toContain(NOT_WRITTEN)
  })
})

describe("the list", () => {
  it("marks only the entries without a text", () => {
    expect(list([empty, written]).match(/Placeholder/g)).toHaveLength(1)
    expect(list([empty, written])).toContain("2 entries")
  })

  it("has no box without rows", () => {
    const page = list([written])

    expect(page).toContain("1 entry<")
    expect(page).toContain('<section aria-label="Methods"')
    expect(page).not.toContain('<section aria-label="Standards"')
  })
})

describe("a workspace's own entries", () => {
  const mine: Standard = {
    ...empty,
    key: "own-1",
    code: "WS-01",
    workspace: "Dryer Works",
  }

  const own = (
    state: OwnStandards["state"],
    entries: Standard[] = []
  ): OwnStandards => ({ name: "Dryer Works", state, entries })

  const BOX = '<section aria-label="Dryer Works"'

  it("are in a box above the others, and in the count", () => {
    const page = list([empty], own("found", [mine]))

    expect(page).toContain("2 entries")
    expect(page.indexOf(BOX)).toBeGreaterThan(-1)
    expect(page.indexOf(BOX)).toBeLessThan(
      page.indexOf('<section aria-label="Standards"')
    )
    // The search covers both, and the box goes with its last row.
    expect(list([empty], own("found", [mine]), "ws01")).toContain("1 entry<")
    expect(list([empty], own("found", [mine]), "iso1")).not.toContain(BOX)
    expect(list([empty], own("found"))).toBe(list([empty]))
  })

  it("say that they are read, and keep those read before meanwhile", () => {
    const reading = list([empty], own("reading"))

    expect(reading).toContain("Loading…")
    expect(reading).toContain("1 entry<")
    expect(list([empty], own("reading"), "zzz")).not.toContain("Nothing fits")
    expect(list([empty], own("reading", [mine]))).not.toContain("Loading…")
    expect(list([empty], own("reading", [mine]))).toContain("WS-01")
  })

  it("offer Try again when they could not be read, beside the others", () => {
    const page = list([empty], own("failed"))

    expect(page).toContain("entries could not be loaded.")
    expect(page).toContain("Try again")
    expect(page).toContain("ISO 1")
  })

  it("say from which workspace they are, as IMHOGEN's do not", () => {
    expect(detail(mine)).toMatch(/Kind.*From.*Dryer Works.*Used for/)
    expect(detail(empty)).not.toContain("From")
  })
})
