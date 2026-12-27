// eslint-disable-next-line no-restricted-imports -- React's own, not the app's server/
import { renderToStaticMarkup } from "react-dom/server"
import { describe, expect, it } from "vitest"

import { StandardDetail } from "@/components/standards/standard-detail"
import { StandardsList } from "@/components/standards/standards-list"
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

const list = (entries: Standard[]) =>
  renderToStaticMarkup(
    <StandardsList
      entries={entries}
      search=""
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
