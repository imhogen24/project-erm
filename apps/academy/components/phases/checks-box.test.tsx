// eslint-disable-next-line no-restricted-imports -- React's own, not the app's server/
import { renderToStaticMarkup } from "react-dom/server"
import { describe, expect, it } from "vitest"

import { statedChecks } from "@/lib/check-state"
import type { ShownPhaseState } from "@/lib/phase-state"
import { ChecksBox } from "./phase-boxes"
import { PhaseGate } from "./phase-gate"

const checks = [
  {
    id: "CHK-01",
    check: "Problems free of solution bias, gaps routed",
    found: "0 of 0 problems, 0 of 0 gaps",
    needed: "At least 3 problems, 3 gaps",
    screen: { toolId: "04A-P1.1", name: "Problem & Bias Filter" },
    problem: "Only 0 of 3 problems are complete.",
  },
]

type Of = {
  state?: ShownPhaseState
  screen?: "draft" | "notStarted"
  wasChecked?: boolean
}

const stated = ({ state = "open", screen = "draft", wasChecked }: Of) =>
  statedChecks(checks, {
    state,
    screens: [{ toolId: "04A-P1.1", state: screen }],
    wasChecked,
  })

const drawn = (of: Of = {}) =>
  renderToStaticMarkup(<ChecksBox projectId="1" checks={stated(of)} isOpened />)

const dialOf = (of: Of) =>
  renderToStaticMarkup(<PhaseGate headline="P1" checks={stated(of)} />)

describe("the checks of a phase", () => {
  it("say what they found and that they failed", () => {
    expect(drawn()).toContain("0 of 0 problems")
    expect(drawn()).toContain("Failed")
  })

  it("keep each ID an element of its own, apart from the name of its column", () => {
    expect(drawn()).toContain(">CHK-01<")
  })

  it('show "-" under Found and Result when nothing was checked, with the screen still a link', () => {
    const html = drawn({ wasChecked: false })

    expect(html).not.toContain("0 of 0")
    expect(html).not.toContain("Failed")
    expect(html).not.toContain("Passed")
    expect(html.match(/>-</g)).toHaveLength(2)
    expect(html).toContain("tools/04A-P1.1")
    expect(dialOf({ wasChecked: false })).not.toContain("look-dial-words")
  })

  it.each(["open", "open_for_change", "sent_back"] as const)(
    "are not red while the team still works on it: %s",
    (state) => {
      expect(drawn({ state })).toContain('data-ring="open"')
      expect(drawn({ state })).not.toContain('data-ring="failed"')
      expect(drawn({ state })).toContain("Failed")
      expect(dialOf({ state })).not.toContain("--destructive")
    }
  )

  it.each(["in_review", "approved", "approved_thesis_only"] as const)(
    "are red in the list and on the dial once somebody looks at them: %s",
    (state) => {
      expect(drawn({ state })).toContain('data-ring="failed"')
      expect(dialOf({ state })).toContain("--destructive")
    }
  )

  it("are never red while they wait for screens nobody began", () => {
    const of = { state: "in_review", screen: "notStarted" } as const

    expect(drawn(of)).toContain('data-ring="open"')
    expect(dialOf(of)).not.toContain("--destructive")
  })
})
