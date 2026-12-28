// eslint-disable-next-line no-restricted-imports -- React's own, not the app's server/
import { renderToStaticMarkup } from "react-dom/server"
import { expect, it } from "vitest"

import { OriginBoxes } from "./origin-boxes"

it("breaks a long word in the source project's title when it is a link", () => {
  const html = renderToStaticMarkup(
    <OriginBoxes
      origin={{
        source: { title: "Longword", code: "IGA-2026-001", path: "/source" },
        result: { id: "EQ-01", name: "Peeler" },
        phase: "P4 Equipment",
        version: 1,
        started: { at: new Date("2027-01-04"), by: "Esi" },
        facts: [],
        hasChanged: false,
      }}
    />
  )

  const [link] = html.match(/<a [^>]*>Longword<\/a>/) ?? []

  expect(link).toContain("overflow-wrap:anywhere")
})
