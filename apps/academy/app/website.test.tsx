import { readdirSync, readFileSync } from "node:fs"
import { join } from "node:path"

import { renderToStaticMarkup } from "react-dom/server"
import { beforeEach, describe, expect, it, vi } from "vitest"

import PlansRoute, { metadata as plansMetadata } from "@/app/plans/page"
import robots from "@/app/robots"
import sitemap from "@/app/sitemap"
import { ClosingFees } from "@/components/website/closing-fees"
import { PlansPage } from "@/components/website/plans-page"
import { PlansSection } from "@/components/website/plans-section"
import { reportPages } from "@/components/website/report-pages"
import { Website } from "@/components/website/website"
import { env } from "@/env"
import { closingFeeParts, whatWorks } from "@/lib/website"
import { routes } from "@/lib/project-routes"
import { roleNames } from "@/lib/role-names"
import { themeOf, websiteTheme } from "@/lib/website-theme"
import { withDatabase } from "@/server/database"

const throwingDatabase = () => {
  throw new Error("The database does not answer")
}

// Each page asks whether there is a quote, and is drawn without that link when it cannot know.
beforeEach(() => {
  vi.spyOn(console, "error").mockImplementation(() => undefined)
})

const landing = () =>
  withDatabase(throwingDatabase, async () =>
    renderToStaticMarkup(await Website({ hasQuotes: false }))
  )

const plansPage = () =>
  withDatabase(throwingDatabase, async () =>
    renderToStaticMarkup(await PlansRoute())
  )

const pages = [
  ["/", landing],
  ["/plans", plansPage],
] as const

// What a person reads of it.
const wordsOf = (drawn: string) =>
  drawn.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ")

// Every scene, whole: what lies between its opening tag and its own end.
function scenesOf(drawn: string): string[] {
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

      throw new Error("A scene has no end")
    }
  )
}

const pricesOf = (words: string) =>
  new Set([...words.matchAll(/GHS\s([\d.,]*\d)/g)].map(([, amount]) => amount))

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

describe("the three plans", () => {
  const drawnWith = (capstonePro: boolean, studioAi: boolean) => {
    const onSale = { capstone_pro: capstonePro, studio_ai: studioAi }

    return [
      renderToStaticMarkup(<PlansPage hasQuotes={false} onSale={onSale} />),
      renderToStaticMarkup(<PlansSection onSale={onSale} />),
    ] as const
  }

  // Every button of the plans' own part of a page: its words, its tone and where it leads.
  const buttonsOf = (drawn: string) =>
    [
      ...drawn
        .slice(drawn.search(/>Academy Free<\/h[23]>/))
        .split('id="compare"')[0]!
        .matchAll(/<a ([^>]*data-slot="button"[^>]*)>([^<]*)/g),
    ].map(([, attributes, words]) => ({
      words,
      isWhite: attributes!.includes('data-variant="default"'),
      leads: /href="([^"]*)"/.exec(attributes!)![1],
    }))

  const leads = "/sign-up?as=student"

  it("all have Start Project while nothing is on sale, and only one is white", async () => {
    for (const drawn of [
      ...drawnWith(false, false),
      await landing(),
      await plansPage(),
    ]) {
      for (const name of ["Academy Free", "Capstone Pro", "Studio AI"]) {
        expect(drawn).toMatch(new RegExp(`>${name}</h[23]>`))
      }

      expect(buttonsOf(drawn).slice(0, 3)).toEqual([
        { words: "Start Project", isWhite: true, leads },
        { words: "Start Project", isWhite: false, leads },
        { words: "Start Project", isWhite: false, leads },
      ])
    }
  })

  it("name the plan on its button once it is on sale, and stay quiet", () => {
    for (const drawn of drawnWith(true, true)) {
      expect(buttonsOf(drawn)).toEqual([
        { words: "Start Project", isWhite: true, leads },
        { words: "Choose Capstone Pro", isWhite: false, leads },
        { words: "Choose Studio AI", isWhite: false, leads },
      ])
    }

    for (const drawn of drawnWith(true, false)) {
      expect(buttonsOf(drawn).map(({ words }) => words)).toEqual([
        "Start Project",
        "Choose Capstone Pro",
        "Start Project",
      ])
    }
  })

  it("have both prices on both pages", async () => {
    for (const html of [landing, plansPage]) {
      const words = wordsOf(await html())

      for (const price of ["400", "700", "800", "1,400"]) {
        expect(words).toContain(`GHS ${price}`)
      }
    }
  })

  it("say that paying once at the end is for Academy Free", async () => {
    expect(await landing()).toContain(
      "On Academy Free you pay once, at the end."
    )
    expect(await plansPage()).toContain(
      "On Academy Free, your team pays it once, with the last phase."
    )
  })
})

describe("the comparison", () => {
  it("has one sign in a cell: a tick, a line, or the word itself", async () => {
    const cells = [
      ...(await plansPage()).matchAll(/role="cell"[^>]*>(.*?)<\/div>/g),
    ].map(([, cell]) => cell!.slice(cell!.indexOf("</span>") + 7))

    expect(cells).toHaveLength(20 * 3)

    for (const cell of cells) {
      const seen = wordsOf(cell.replace(/<span class="sr-only">[^<]*/g, ""))
      const hasSign = /<svg|aria-hidden/.test(cell)

      expect(hasSign, cell).toBe(seen.trim() === "")
      expect(cell.includes("<svg"), cell).toBe(
        cell.includes('<span class="sr-only">Yes</span>')
      )
      expect(seen).not.toMatch(/\b(Yes|No)\b(?! limit)/)
    }
  })
})

describe("the closing fee", () => {
  const PAYING = /unlocks|split it|Mobile Money|voucher|refund policy/i

  it("says how it is paid only once it can be", async () => {
    const parts = closingFeeParts({ ...whatWorks, closingPayment: true })

    expect(await plansPage()).not.toMatch(PAYING)
    expect(await landing()).not.toMatch(PAYING)

    const open = renderToStaticMarkup(<ClosingFees parts={parts} />)

    for (const { name, says } of parts) {
      expect(open).toContain(name)
      expect(open).toContain(says)
    }

    expect(open).toContain('href="/delivery-and-refund-policy"')
  })

  it("says the three fees and what each student pays", async () => {
    const words = wordsOf(await plansPage())

    expect(words).toMatch(/One project GHS 200 GHS 50 for each of four/)
    expect(words).toMatch(/linked design GHS 320 GHS 80 for each of four/)
    expect(words).toMatch(/each team GHS 150 GHS 37\.50 for each of four/)
  })
})

describe.each(pages)("the public page %s", (path, html) => {
  it("draws without the database and without the link to the quotes, with no form", async () => {
    expect(await html()).not.toMatch(/<(form|input|textarea|iframe)\b/)
    expect(await html()).toContain("<footer")
    expect(await html()).not.toContain('href="/feedback"')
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
  it("says no other price than those of the plans and the closing fee of a project", async () => {
    expect(pricesOf(wordsOf(await landing()))).toEqual(
      new Set(["200", "400", "700", "800", "1,400"])
    )
  })

  it("has no table and no picture but the logo and the machine, and nobody can reach a scene", async () => {
    const drawn = await landing()
    const scenes = scenesOf(drawn)

    expect(drawn).not.toMatch(/role="table"|<table|column-header-row/)

    for (const [image] of drawn.matchAll(/<img[^>]*>/g)) {
      expect(image).toMatch(/logo\.png|src="\/machine\/[a-z0-9-]+\.avif"/)
      // Its place is there before it is, so nothing jumps.
      expect(image).toMatch(/ width="\d+" height="\d+"/)
    }

    // The opening, five pieces of the app, a thesis and a page.
    expect(scenes).toHaveLength(1 + 5 + 2)

    for (const scene of scenes) {
      expect(scene).not.toMatch(
        /<(a|button|h[1-6]|main|nav|header|input|select)\b|role=/
      )

      // What a picture in a scene shows is said once, by the scene.
      for (const [image] of scene.matchAll(/<img[^>]*>/g)) {
        expect(image).toContain('alt=""')
      }
    }
  })

  it("lists the seven phases with number, name, sentence and what each picture shows", async () => {
    const [list] = (await landing()).match(
      /<ol aria-label="The phases of a project"[^]*?<\/ol>/
    )!

    const items = list.split("<li").slice(1)
    const { phases } = routes["AC-PD"]

    expect(items).toHaveLength(phases.length)

    const shown = items.map((item, index) => {
      expect(wordsOf(`<li${item}`)).toMatch(
        new RegExp(
          `^ P${phases[index]!.number} ${phases[index]!.name} You (have|know) .+\\. $`
        )
      )

      return item.match(/<img[^>]* alt="([^"]+\.)"/)![1]
    })

    expect(new Set(shown).size).toBe(phases.length)
  })

  it("asks for the opening's picture first and for no other before somebody comes near", async () => {
    const images = [
      ...(await landing()).matchAll(/<img[^>]*\/machine\/[^>]*>/g),
    ].map(([image]) => image)

    expect(images[0]).toMatch(/opening-/)
    expect(images[0]).toMatch(/fetchpriority="high"/i)

    for (const image of images.slice(1)) {
      expect(image).toContain('loading="lazy"')
    }
  })

  it("shows the sample's own answers in its scenes", async () => {
    const shown = scenesOf(await landing()).map((scene) =>
      wordsOf(scene).replaceAll("&amp;", "&")
    )

    const sceneWith = (text: string) => {
      const found = shown.find((words) => words.includes(text))

      expect(found, text).toBeDefined()

      return found!
    }

    const opening = sceneWith("Master Design Spec")

    expect(opening).toMatch(
      /DS-001 Continuous cassava peeling & grating throughput At least 150 kg\/hr/
    )
    expect(opening).toMatch(/DS-014 Maximum machine length At most 1200 mm/)
    expect(opening).toMatch(
      /Dr\. K\. Mensah-Bonsu on DS-014 @Abena Darkoa will this fit through a workshop door with the hopper on\?/
    )
    expect(opening).toMatch(
      /The hopper lifts off, and the body is 800 mm wide\. AD Abena Darkoa/
    )
    // The width on the drawing is the one of the answer.
    expect(opening).toMatch(/^ ?800 mm /)

    // The winner first, each with its total.
    expect(sceneWith("Winner")).toMatch(
      /C1 Winner 4\.79 Modular Dual-Drum .* C2 3\.82 .* C3 3\.59 /
    )
    expect(sceneWith("Timed batch weigh test")).toMatch(
      /DS-001 .* At least 150 kg\/hr At least At most Exactly Between Is /
    )

    const checks = sceneWith("checks passed")

    expect(checks).toMatch(/6 of 7 checks passed/)
    expect(checks).toMatch(
      /Every organ frozen Zero open concept risks Found 1, needed 0\. Still open: RSK-C4\. $/
    )
    expect(sceneWith("students signed")).toMatch(
      /Kwaku Boateng Project Lead 14 Jan 2027.*Dr\. K\. Mensah-Bonsu Supervisor P1 Brief and specifications 3 of 3 students signed Send back Approve 15 Jan 2027 P2 Concepts Open $/
    )
    expect(sceneWith("@Abe ")).toMatch(
      /Kwaku Boateng Project Lead .*Abena Darkoa CAD & Drafting Specialist $/
    )
  })

  it("names nobody on the thesis and the portfolio, which the sample does not have", async () => {
    const handedIn = (await landing()).split('id="hand-in"')[1]!

    for (const scene of scenesOf(handedIn)) {
      expect(scene).not.toMatch(/Cassava|Boateng|Mensah|Frimpong|Darkoa/)
    }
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

    expect(await landing()).toMatch(
      /id="phases"[^]*id="routes"[^]*id="supervisors"/
    )
  })

  it("has every phase of all four routes in the page, each with its own number", async () => {
    const drawn = await landing()

    for (const { name, phases, leavesOut } of Object.values(routes)) {
      const [list] = drawn.match(
        new RegExp(`<ol aria-label="Phases of ${name}"[^]*?</ol>`)
      )!

      expect(wordsOf(list).trim()).toBe(
        phases.map((phase) => `P${phase.number} ${phase.name}`).join(" ")
      )
      expect(drawn).toContain(leavesOut)
    }
  })
})

describe("the page Plans", () => {
  it("has the prices of the plans and the three closing fees, and no picture", async () => {
    const drawn = await plansPage()

    expect(pricesOf(wordsOf(drawn))).toEqual(
      new Set("400 700 800 1,400 200 320 150 50 80 37.50".split(" "))
    )
    expect(scenesOf(drawn)).toHaveLength(0)
  })

  it("has a title and a description of its own", () => {
    expect(plansMetadata.title).toBe("Plans and prices · IMHOGEN Academy")
    expect(plansMetadata.description).toMatch(/closing fee/)
  })
})

const tsxIn = (folder: string) =>
  readdirSync(folder, { recursive: true, encoding: "utf8" }).flatMap((name) =>
    name.endsWith(".tsx") ? [join(folder, name)] : []
  )

// The files of the public website, and every part of the look they use. The app's frame has
// parts of the look too, and those do move with the router.
function websiteFiles() {
  const files = new Set(tsxIn("components/website"))

  for (const file of files) {
    const uses = readFileSync(file, "utf8").matchAll(
      /from "@\/(components\/look\/[^"]+)"/g
    )

    for (const [, part] of uses) {
      files.add(`${part}.tsx`)
    }
  }

  return [...files]
}

// The browser alone moves from these pages. A router link beside the plain jump to a section
// is where a second click did nothing and Back showed the wrong page.
it("has no link of the router on the public website", () => {
  const files = websiteFiles()

  expect(files.length).toBeGreaterThan(20)
  expect(files).toContain("components/look/look-link.tsx")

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

it("tells search engines of the website and the demo, at the app's address", async () => {
  const address = (path: string) => new URL(path, env.BETTER_AUTH_URL).href
  const listed = await withDatabase(throwingDatabase, () => sitemap())

  expect(listed.map(({ url }) => url)).toEqual([
    address("/"),
    address("/plans"),
    address("/about"),
    address("/faq"),
    address("/terms-of-service"),
    address("/privacy-policy"),
    address("/delivery-and-refund-policy"),
    address("/demo"),
  ])
  expect(robots().sitemap).toBe(address("/sitemap.xml"))
})
