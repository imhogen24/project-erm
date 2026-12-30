// eslint-disable-next-line no-restricted-imports -- React's own, not the app's server/
import { renderToStaticMarkup } from "react-dom/server"
import { describe, expect, it } from "vitest"

import { ChecksBox } from "./phase-boxes"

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

const drawn = (wasChecked: boolean) =>
  renderToStaticMarkup(
    <ChecksBox projectId="1" checks={checks} isOpened wasChecked={wasChecked} />
  )

describe("the checks of a phase", () => {
  it("say what they found and that they failed", () => {
    expect(drawn(true)).toContain("0 of 0 problems")
    expect(drawn(true)).toContain("Failed")
  })

  it("keep each ID an element of its own, apart from the name of its column", () => {
    expect(drawn(true)).toContain(">CHK-01<")
  })

  it('show "-" under Found and Result when nothing was checked, with the screen still a link', () => {
    const html = drawn(false)

    expect(html).not.toContain("0 of 0")
    expect(html).not.toContain("Failed")
    expect(html).not.toContain("Passed")
    expect(html.match(/>-</g)).toHaveLength(2)
    expect(html).toContain("tools/04A-P1.1")
  })
})
