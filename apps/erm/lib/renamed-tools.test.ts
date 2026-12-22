import { describe, expect, it } from "vitest"

import { renamedTool } from "./renamed-tools"

describe("renamedTool", () => {
  it("gives a renamed tool's new ID", () => {
    expect(renamedTool("CATK1.1")).toBe("P1.1")
    expect(renamedTool("CATK1.6")).toBe("P1.6")
    expect(renamedTool("CATK1.7")).toBe("P2.2")
    expect(renamedTool("CATK2.2")).toBe("P3a.2")
  })

  it("gives nothing for a tool that kept its ID", () => {
    expect(renamedTool("P1.1")).toBeUndefined()
    expect(renamedTool("D1.8")).toBeUndefined()
    expect(renamedTool("toString")).toBeUndefined()
  })
})
