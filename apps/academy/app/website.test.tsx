import { renderToStaticMarkup } from "react-dom/server"
import { describe, expect, it } from "vitest"

import robots from "@/app/robots"
import sitemap from "@/app/sitemap"
import { reportPages } from "@/components/website/report-pages"
import { PlansTable } from "@/components/website/plans-table"
import { Website } from "@/components/website/website"
import { env } from "@/env"
import { roleNames } from "@/lib/role-names"
import { withDatabase } from "@/server/database"

const throwingDatabase = () => {
  throw new Error("The database must not be read on the public website")
}

const html = () =>
  withDatabase(throwingDatabase, () => renderToStaticMarkup(<Website />))

// What a person reads of it.
const wordsOf = (drawn: string) => drawn.replace(/<[^>]+>/g, " ")

function expectNoCodes(words: string) {
  expect(words).not.toMatch(/\b(AG|PG|RG)-\d|\bCL3\b|\bAC-(PD|PR|RD)\b/)
  expect(words).not.toMatch(/KNUST|Linear|\$/)

  // Observer, Mentor and IMHOGEN are words, not codes.
  const codes = Object.keys(roleNames).filter((role) =>
    /^[A-Z]{2,3}$/.test(role)
  )

  expect(codes).toEqual(["PL", "DE", "AN", "CA", "TE", "SUP"])
  expect(words.match(new RegExp(`\\b(${codes.join("|")})\\b`, "g"))).toBeNull()
}

describe("the plans on sale", () => {
  const drawn = (onSale?: Parameters<typeof PlansTable>[0]["onSale"]) =>
    renderToStaticMarkup(<PlansTable onSale={onSale} />)

  it("have a button to sign up and no mark, and the others the reverse", () => {
    const sold = drawn({ capstone_pro: true, studio_ai: false })

    expect(sold).toMatch(
      /href="\/sign-up\?as=student"[^>]*>Choose Capstone Pro</
    )
    expect(sold).toContain('aria-label="Capstone Pro"')
    expect(sold).not.toContain("Choose Studio AI")
    expect(sold).toContain('aria-label="Studio AI, Coming soon"')
  })

  it("are none yet", () => {
    expect(drawn()).not.toContain("Choose ")
    expect(drawn()).toContain('aria-label="Capstone Pro, Coming soon"')
    expect(drawn()).toContain('aria-label="Studio AI, Coming soon"')
  })
})

describe("the public website", () => {
  it("draws without the database, with no form", async () => {
    const drawn = await html()

    expect(drawn).toContain(
      "Your final-year project, from first brief to thesis"
    )
    expect(drawn).not.toMatch(/<(form|input|textarea|iframe)\b/)
  })

  it("has one h1, and skips no level of heading", async () => {
    const levels = [...(await html()).matchAll(/<h([1-6])\b/g)].map(
      ([, level]) => Number(level)
    )

    expect(levels.filter((level) => level === 1)).toHaveLength(1)
    expect(levels[0]).toBe(1)

    for (const [index, level] of levels.entries()) {
      expect(level).toBeLessThanOrEqual((levels[index - 1] ?? 0) + 1)
    }
  })

  it("says no internal code, no other price and no university", async () => {
    const words = wordsOf(await html())

    expectNoCodes(words)

    const prices = [...words.matchAll(/GHS ([\d.,]*\d)/g)].map(
      ([, amount]) => amount
    )

    expect(new Set(prices)).toEqual(
      new Set(
        // The closing fee, then the plans for 16 and for 32 weeks.
        "200 320 150 50 80 37.50 400 700 800 1,400".split(" ")
      )
    )
  })

  // The dialog is closed in the page above, so its pages are drawn by themselves.
  it("says no internal code on any page of the sample report", () => {
    for (const { name, content } of reportPages()) {
      const words = wordsOf(renderToStaticMarkup(content))

      expect(words.trim(), name).not.toBe("")
      expectNoCodes(words)
    }
  })
})

it("tells search engines of the website and the demo, at the app's address", () => {
  const address = (path: string) => new URL(path, env.BETTER_AUTH_URL).href

  expect(sitemap().map(({ url }) => url)).toEqual([
    address("/"),
    address("/demo"),
  ])
  expect(robots().sitemap).toBe(address("/sitemap.xml"))
})
