import { describe, expect, it } from "vitest"

import { demoPhaseTree } from "@/lib/demo-project"
import { placeOf } from "@/lib/place"

const at = (current: string) =>
  placeOf(current, {
    links: [{ href: "/demo", label: "Overview" }],
    phases: demoPhaseTree(),
    toolPath: (toolId) => `/demo/tools/${toolId}`,
  })

describe("where a page stands", () => {
  it("is the page of the menu alone, where no phase has it", () => {
    expect(at("/demo")).toEqual({ page: { href: "/demo", label: "Overview" } })
  })

  it("is the phase and then the screen", () => {
    expect(at("/demo/tools/02A-P1.6")).toEqual({
      phase: {
        title: "P1 Brief and specifications",
        code: "P1",
        name: "Brief and specifications",
        href: "/demo/phases/02A",
        state: "approved",
      },
      page: {
        href: "/demo/tools/02A-P1.6",
        label: expect.stringMatching(/\w/),
      },
    })
  })

  it("is nothing for a page the menu does not have", () => {
    expect(at("/somewhere-else")).toBeUndefined()
  })
})
