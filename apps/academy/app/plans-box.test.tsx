import {
  AppRouterContext,
  type AppRouterInstance,
} from "next/dist/shared/lib/app-router-context.shared-runtime"
import { renderToStaticMarkup } from "react-dom/server"
import { describe, expect, it } from "vitest"

import { PlansBox } from "@/components/plan/plans-box"
import { plans } from "@/lib/plan-passes"
import type { PlanView } from "@/lib/plan-page"
import { ghsText } from "@/lib/closing-fee"
import { paidPlans, passLengths, planPrices } from "@/lib/plan-prices"
import { closingFeeLine } from "@/lib/website"

// The buttons that buy ask for the router, and use it only once they are pressed.
const router: AppRouterInstance = {
  back: () => undefined,
  forward: () => undefined,
  refresh: () => undefined,
  push: () => undefined,
  replace: () => undefined,
  prefetch: () => undefined,
}

const onFree: PlanView = {
  inForce: "academy_free",
  activeProjects: "1 of 1",
  closingFee: "GHS 200 for each project",
  offers: [],
  payments: [],
}

const drawn = (plan: Partial<PlanView>) =>
  renderToStaticMarkup(
    <AppRouterContext value={router}>
      <PlansBox workspaceId="1" plan={{ ...onFree, ...plan }} />
    </AppRouterContext>
  )

const columnsOf = (html: string) =>
  [...html.matchAll(/role="columnheader" aria-label="([^"]+)"/g)].map(
    ([, name]) => name
  )

const ALL = ["Academy Free", "Capstone Pro", "Studio AI"]

// What is read, without the tags.
const wordsOf = (html: string) =>
  html.replaceAll(/<[^>]+>/g, " ").replaceAll("\u00a0", " ")

// The buttons that buy, each with its tone.
const buttonsOf = (html: string) =>
  [...html.matchAll(/<button[^>]*>/g)].flatMap(({ 0: tag, index }) => {
    const name = html.slice(index + tag.length).split("<")[0]!

    return /^(Buy|Add)/.test(name)
      ? [`${name}, ${/data-variant="(\w+)"/.exec(tag)?.[1]}`]
      : []
  })

const offersFor = (...wanted: (typeof paidPlans)[number][]) =>
  wanted.map((plan) => ({
    how: "buy" as const,
    offer: { plan, name: plans[plan].name, lengths: [] },
  }))

describe("the plans on the page Plan", () => {
  it("are all three with both prices, without a button, while nothing can be bought", () => {
    const html = drawn({})
    const words = wordsOf(html)

    expect(columnsOf(html)).toEqual(ALL)
    expect(
      [...html.matchAll(/<h3[^>]*>([^<]+)/g)].map(([, name]) => name)
    ).toEqual(ALL)

    for (const plan of paidPlans) {
      for (const weeks of passLengths) {
        expect(words).toContain(ghsText(planPrices[plan][weeks]))
      }
    }

    expect(buttonsOf(html)).toEqual([])
    expect(html).not.toContain("plan-button")
    expect(words).not.toMatch(/soon|Start Project|not on sale/i)
  })

  it.each(["academy_free", "capstone_pro", "studio_ai"] as const)(
    "mark %s where it is in force, in the cells and in the comparison",
    (inForce) => {
      const html = drawn({ inForce })

      expect(columnsOf(html)).toEqual(ALL)
      expect(html.match(/Your plan/g)).toHaveLength(2)
      expect(html.match(/look-lit/g)).toHaveLength(1)
    }
  )

  it("have a button for what can be bought, and one of them is the main one", () => {
    expect(
      buttonsOf(drawn({ offers: offersFor("capstone_pro", "studio_ai") }))
    ).toEqual(["Buy Capstone Pro, default", "Buy Studio AI, secondary"])
    expect(buttonsOf(drawn({ offers: offersFor("studio_ai") }))).toEqual([
      "Buy Studio AI, default",
    ])
  })

  it("leave the plan of a purchase that waits to Change", () => {
    // SAFETY: the box reads only the plan and the ID of a purchase.
    const purchase = { id: "2", plan: "studio_ai" } as PlanView["purchase"]

    expect(
      buttonsOf(
        drawn({ purchase, offers: offersFor("capstone_pro", "studio_ai") })
      )
    ).toEqual(["Buy Capstone Pro, secondary"])
  })

  it("say the closing fee in one line, and which plans include it", () => {
    expect(closingFeeLine()).toBe(
      "The closing fee is GHS 200 for one project. Capstone Pro and Studio AI include it."
    )
    expect(wordsOf(drawn({}))).toContain(closingFeeLine())
  })

  it("have a tick without a word beside it", () => {
    const html = drawn({})
    const seen = html.replace(/<span class="sr-only">[^<]*/g, "")

    expect(html).toContain('<span class="sr-only">Yes</span>')
    expect(seen).not.toMatch(/>(Yes|No|-)</)
  })
})
