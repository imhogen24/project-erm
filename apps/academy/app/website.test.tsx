import { readdirSync, readFileSync } from "node:fs"
import { join } from "node:path"

import { renderToStaticMarkup } from "react-dom/server"
import { describe, expect, it } from "vitest"

import PlansRoute, { metadata as plansMetadata } from "@/app/plans/page"
import robots from "@/app/robots"
import sitemap from "@/app/sitemap"
import { PlanCells } from "@/components/website/plan-cells"
import { PlansTable } from "@/components/website/plans-table"
import { reportPages } from "@/components/website/report-pages"
import { Website } from "@/components/website/website"
import { env } from "@/env"
import { roleNames } from "@/lib/role-names"
import { themeOf, websiteTheme } from "@/lib/website-theme"
import { withDatabase } from "@/server/database"

const throwingDatabase = () => {
  throw new Error("The database must not be read on the public website")
}

const landing = () =>
  withDatabase(throwingDatabase, async () =>
    renderToStaticMarkup(await Website())
  )

const plansPage = () =>
  withDatabase(throwingDatabase, async () =>
    renderToStaticMarkup(<PlansRoute />)
  )

const pages = [
  ["/", landing],
  ["/plans", plansPage],
] as const

// What a person reads of it.
const wordsOf = (drawn: string) =>
  drawn.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ")

// Every picture of the app, whole: what lies between its opening tag and its own end.
function picturesOf(drawn: string): string[] {
  return [...drawn.matchAll(/<div aria-hidden="true" inert=""[^>]*>/g)].map(
    ({ index }) => {
      let depth = 0

      for (const { 0: tag, index: at } of drawn
        .slice(index)
        .matchAll(/<div\b[^>]*>|<\/div>/g)) {
        depth += tag === "</div>" ? -1 : 1

        if (depth === 0) {
          return drawn.slice(index, index + at)
        }
      }

      throw new Error("A picture has no end")
    }
  )
}

const pricesOf = (words: string) =>
  new Set([...words.matchAll(/GHS ([\d.,]*\d)/g)].map(([, amount]) => amount))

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
  const sold = { capstone_pro: true, studio_ai: false }
  const CHOOSE = /href="\/sign-up\?as=student"[^>]*>Choose Capstone Pro</

  it("have a button to sign up and no mark in the comparison, and the others the reverse", () => {
    const drawn = renderToStaticMarkup(<PlansTable onSale={sold} />)

    expect(drawn).toMatch(CHOOSE)
    expect(drawn).toContain('aria-label="Capstone Pro"')
    expect(drawn).not.toContain("Choose Studio AI")
    expect(drawn).toContain('aria-label="Studio AI, Coming soon"')
  })

  it("have the same in the three plans of the landing page", () => {
    const drawn = renderToStaticMarkup(<PlanCells onSale={sold} />)

    expect(drawn).toMatch(CHOOSE)
    expect(drawn).not.toContain("Choose Studio AI")
    expect(drawn).toMatch(/>Capstone Pro<\/h3><\/div>/)
    expect(drawn).toMatch(/>Studio AI<\/h3><span[^>]*>Coming soon</)
  })

  it("are none yet, on either page", () => {
    const table = renderToStaticMarkup(<PlansTable />)
    const cells = renderToStaticMarkup(<PlanCells />)

    expect(table + cells).not.toContain("Choose ")
    expect(table).toContain('aria-label="Capstone Pro, Coming soon"')
    expect(table).toContain('aria-label="Studio AI, Coming soon"')
    expect(cells).toMatch(/>Capstone Pro<\/h3><span[^>]*>Coming soon</)
    expect(cells).toMatch(/>Studio AI<\/h3><span[^>]*>Coming soon</)
  })
})

describe.each(pages)("the public page %s", (path, html) => {
  it("draws without the database, with no form", async () => {
    expect(await html()).not.toMatch(/<(form|input|textarea|iframe)\b/)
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

  it("says no internal code and no university", async () => {
    expectNoCodes(wordsOf(await html()))
  })

  it("opens in the website's look, and no page of the app does", () => {
    expect(themeOf(path)).toBe(websiteTheme)
    expect(themeOf("/sign-in")).toBeUndefined()
    expect(themeOf("/demo")).toBeUndefined()
    expect(themeOf("/w/some-id/plan")).toBeUndefined()
  })
})

describe("the landing page", () => {
  it("says no other price than the plans' and the closing fee of a project", async () => {
    expect(pricesOf(wordsOf(await landing()))).toEqual(
      new Set("200 400 700 800 1,400".split(" "))
    )
  })

  it("has no table outside its pictures, and seven pictures that nobody can reach", async () => {
    const drawn = await landing()
    const pictures = picturesOf(drawn)

    const beside = pictures.reduce(
      (rest, each) => rest.replace(each, ""),
      drawn
    )

    expect(/role="table"|<table/.test(beside)).toBe(false)
    // The window, and one for each piece of the app.
    expect(pictures).toHaveLength(7)

    for (const picture of pictures) {
      expect(picture).not.toMatch(/<(a|button|h[1-6]|main|nav|header)\b|<img/)
    }
  })

  it("shows the sample's own answers in its pictures", async () => {
    const shown = picturesOf(await landing()).map(wordsOf)

    const pictureWith = (text: string) => {
      const found = shown.find((words) => words.includes(text))

      expect(found, text).toBeDefined()

      return found!
    }

    const opening = pictureWith("P1.6 Master Design Spec")

    expect(opening).toContain("Continuous cassava peeling &amp; grating")
    expect(opening).toContain("At least 150 kg/hr Timed batch weigh test")
    expect(opening).toContain("Thesis and closing")
    expect(opening).toContain("Open, 6 of 7 checks passed")

    // The totals lead, the winner first, and what each criterion gave follows.
    expect(pictureWith("Weighted Pugh matrix")).toMatch(
      /4\.79 C1 Modular[^.]* Winner 3\.82 C2 .* 3\.59 C3 .*Weighted Pugh matrix C1 C2 C3 Peel Efficiency &amp; Mash Fineness 25 % 1\.2 0\.8 1\.175/
    )
    expect(shown[2]).toMatch(
      /^\s*DS-001 Continuous cassava peeling &amp; grating throughput At least 150 kg\/hr Timed batch weigh test DS-002/
    )
    expect(pictureWith("Zero open concept risks")).toMatch(
      /Every organ frozen 8 of 8 Passed Zero open concept risks Found 1, needed 0\. Still open: RSK-C4\. Failed\s*$/
    )
    expect(pictureWith("workshop door")).toMatch(
      /DS-014.*Dr\. K\. Mensah-Bonsu.*Abena Darkoa.*The hopper lifts off/
    )
    expect(pictureWith("Esi Mansah Design Lead")).toMatch(
      /Kwaku Boateng Project Lead Approved 14 Jan 2027.*Dr\. K\. Mensah-Bonsu Supervisor Approved 15 Jan 2027\s*$/
    )
  })

  it("says between every two phases that the supervisor approves", async () => {
    const gates = (await landing()).match(
      /role="img" aria-label="Your supervisor approves"/g
    )

    // The diagram, then the four routes.
    expect(gates).toHaveLength(6 + (6 + 4 + 5 + 7))
  })

  it("is where Routes and Supervisors lead, also from the page Plans", async () => {
    for (const drawn of [await landing(), await plansPage()]) {
      // In the top bar and in the footer, by the same address on both pages.
      for (const id of ["routes", "supervisors"]) {
        expect(drawn.split(`href="/#${id}"`)).toHaveLength(3)
      }

      expect(drawn).toContain('href="/plans"')
    }

    expect(await landing()).toMatch(/id="routes"[^]*id="supervisors"/)
  })

  it("has the app's table in the window alone, and no table in a cell", async () => {
    const isGrid = picturesOf(await landing()).map((picture) =>
      picture.includes("column-header-row")
    )

    // The last picture is the paper of the thesis, which has its own printed table.
    expect(isGrid).toEqual([true, false, false, false, false, false, true])
  })

  it("has each price of a plan on a line of its own", async () => {
    const drawn = await landing()

    for (const price of [
      "GHS\u00a0400 for 16 weeks",
      "GHS\u00a0700 for 32 weeks",
      "GHS\u00a0800 for 16 weeks",
      "GHS\u00a01,400 for 32 weeks",
    ]) {
      expect(drawn).toContain(`<span class="block">${price}</span>`)
    }
  })
})

describe("the page Plans", () => {
  it("has the three closing fees and every price", async () => {
    expect(pricesOf(wordsOf(await plansPage()))).toEqual(
      new Set("200 320 150 50 80 37.50 400 700 800 1,400".split(" "))
    )
  })

  it("has a title and a description of its own", () => {
    expect(plansMetadata.title).toBe("Plans and prices · IMHOGEN Academy")
    expect(plansMetadata.description).toMatch(/closing fee/)
  })
})

// The browser alone moves from these pages. A router link beside the plain jump to a section
// is where a second click did nothing and Back showed the wrong page.
it("has no link of the router on the public website", () => {
  const files = ["components/website", "components/look"].flatMap((folder) =>
    readdirSync(folder, { recursive: true, encoding: "utf8" }).flatMap(
      (name) => (name.endsWith(".tsx") ? [join(folder, name)] : [])
    )
  )

  expect(files.length).toBeGreaterThan(20)

  for (const file of files) {
    expect(readFileSync(file, "utf8"), file).not.toMatch(
      /from "next\/(link|navigation)"/
    )
  }
})

// The dialog is closed in the page above, so its pages are drawn by themselves.
it("says no internal code on any page of the sample report", () => {
  for (const { name, content } of reportPages()) {
    const words = wordsOf(renderToStaticMarkup(content))

    expect(words.trim(), name).not.toBe("")
    expectNoCodes(words)
  }
})

it("tells search engines of the website and the demo, at the app's address", () => {
  const address = (path: string) => new URL(path, env.BETTER_AUTH_URL).href

  expect(sitemap().map(({ url }) => url)).toEqual([
    address("/"),
    address("/plans"),
    address("/demo"),
  ])
  expect(robots().sitemap).toBe(address("/sitemap.xml"))
})
