import { renderToStaticMarkup } from "react-dom/server"
import { describe, expect, it } from "vitest"

import { PlansBox } from "@/components/plan/plans-box"
import type { PlanView } from "@/lib/plan-page"

const onFree: PlanView = {
  inForce: "academy_free",
  activeProjects: "1 of 1",
  closingFee: "GHS 200 for each project",
  sold: [],
  offers: [],
  payments: [],
}

const drawn = (plan: Partial<PlanView>) =>
  renderToStaticMarkup(
    <PlansBox workspaceId="1" plan={{ ...onFree, ...plan }} />
  )

const columnsOf = (html: string) =>
  [...html.matchAll(/role="columnheader" aria-label="([^"]+)"/g)].map(
    ([, name]) => name
  )

describe("the box Compare plans", () => {
  it("is not there for a workspace on Academy Free while nothing is sold", () => {
    expect(drawn({})).toBe("")
  })

  it("has the plan in force, also when it is not sold", () => {
    const html = drawn({ inForce: "capstone_pro" })

    expect(columnsOf(html)).toEqual(["Academy Free", "Capstone Pro"])
    expect(html).toContain("Compare plans")
    expect(html.match(/Your plan/g)).toHaveLength(1)
    expect(html).not.toMatch(/Studio AI|AI helpers/)
  })

  it("has a tick without a word beside it", () => {
    const html = drawn({ inForce: "capstone_pro" })
    const seen = html.replace(/<span class="sr-only">[^<]*/g, "")

    expect(html).toContain('<span class="sr-only">Yes</span>')
    expect(seen).not.toMatch(/>(Yes|No|-)</)
  })

  it("has the plan of a purchase that waits, also when it is not sold", () => {
    // SAFETY: the box reads only the plan and the ID of a purchase.
    const purchase = { id: "2", plan: "studio_ai" } as PlanView["purchase"]

    expect(columnsOf(drawn({ purchase }))).toEqual([
      "Academy Free",
      "Studio AI",
    ])
  })

  it("has every plan that is sold here", () => {
    expect(columnsOf(drawn({ sold: ["capstone_pro", "studio_ai"] }))).toEqual([
      "Academy Free",
      "Capstone Pro",
      "Studio AI",
    ])
  })
})
