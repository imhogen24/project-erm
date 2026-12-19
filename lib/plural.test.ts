import { describe, expect, it } from "vitest"

import { plural } from "./plural"

describe("plural", () => {
  it("adds es after a hissing end and s otherwise", () => {
    expect(plural("Shift")).toBe("Shifts")
    expect(plural("Batch")).toBe("Batches")
    expect(plural("Box")).toBe("Boxes")
    expect(plural("Inspection")).toBe("Inspections")
  })
})
