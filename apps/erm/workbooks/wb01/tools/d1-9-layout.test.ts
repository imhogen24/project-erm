import { tableLayout, usesReadOnlyLayout } from "@imhogen/ui/lib/column-widths"
import { describe, expect, it } from "vitest"

import { d19 } from "./d1-9"

describe("D1.9 referenceMaterial table layout", () => {
  it("keeps tableLayout widths rather than switching to readOnlyLayout", () => {
    const field = d19.fields.find((each) => each.key === "referenceMaterial")

    expect(field?.type).toBe("table")

    if (field?.type !== "table") {
      return
    }

    expect(usesReadOnlyLayout(field)).toBe(false)

    const opened = {
      document: ["D1.3 Client Discovery Meeting Summary"],
      link: ["/projects/00000000-0000-4000-8000-000000000001/tools/D1.3"],
      status: ["Locked"],
    }

    const layout = tableLayout(field.columns, undefined, false, opened)

    expect(layout.least).toBe("48rem")
  })
})
