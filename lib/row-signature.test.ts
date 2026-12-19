import { describe, expect, it } from "vitest"

import { sameRow } from "@/lib/row-signature"

const signed = {
  description: "Cut 50x50mm RHS",
  status: "Done",
  signOff: { signedBy: "role:WS", signedAt: "2027-07-05T10:15:00.000Z" },
}

describe("sameRow", () => {
  it("matches a row whatever the order of its cells, leaving out its signatures and empty cells", () => {
    expect(
      sameRow(
        signed,
        { status: "Done", notes: undefined, description: "Cut 50x50mm RHS" },
        ["signOff"]
      )
    ).toBe(true)
  })

  it("tells a changed cell apart", () => {
    expect(
      sameRow(signed, { ...signed, description: "Weld the base frame" }, [
        "signOff",
      ])
    ).toBe(false)
    expect(
      sameRow(signed, { description: "Cut 50x50mm RHS" }, ["signOff"])
    ).toBe(false)
  })
})
