import { readdirSync, readFileSync } from "node:fs"
import { join } from "node:path"

import { renderToStaticMarkup } from "react-dom/server"
import { describe, expect, it } from "vitest"

import PlansRoute, { metadata as plansMetadata } from "@/app/plans/page"
import robots from "@/app/robots"
import sitemap from "@/app/sitemap"
import { ClosingFees } from "@/components/website/closing-fees"
import { PlansPage } from "@/components/website/plans-page"
import { PlansSection } from "@/components/website/plans-section"
import { reportPages } from "@/components/website/report-pages"
import { Website } from "@/components/website/website"
import { env } from "@/env"
import { closingFeeLines, whatWorks } from "@/lib/website"
import { routes } from "@/lib/project-routes"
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
  const drawnWith = (capstonePro: boolean, studioAi: boolean) => {
    const onSale = { capstone_pro: capstonePro, studio_ai: studioAi }

    return [
      renderToStaticMarkup(<PlansPage onSale={onSale} />),
      renderToStaticMarkup(<PlansSection onSale={onSale} />),
    ] as const
  }

  const START = /href="\/sign-up\?as=student"[^>]*>Start Project</

  const chooses = (word: string, name: string) =>
    new RegExp(
      `href="/sign-up\\?as=student" aria-label="Choose ${word}, ${name}"[^>]*>Choose ${word}<`
    )

  const PAID = /Capstone|Studio AI|Choose |Compare (the|every)|[Cc]omparison/

  it("are none today, on both pages, and nothing hints at one", async () => {
    const drawn = [
      ...drawnWith(false, false),
      await landing(),
      await plansPage(),
    ]

    for (const each of drawn) {
      expect(each).toMatch(START)
      expect(each).not.toMatch(PAID)
      // The routes of the landing page are <details> too.
      expect(each).not.toMatch(/<details class="[^"]*plans-compare/)
      expect(each).not.toContain('role="table"')
    }

    expect(`${plansMetadata.title} ${plansMetadata.description}`).not.toMatch(
      PAID
    )
  })

  it("stand beside Academy Free once one is sold, with a comparison closed at first", () => {
    const [page, section] = drawnWith(true, false)

    for (const each of [page, section]) {
      expect(each).toMatch(START)
      expect(each).toMatch(chooses("Pro", "Capstone Pro"))
      expect(each).toContain("GHS\u00a0400 for 16 weeks")
      expect(each).toContain("GHS\u00a0700 for 32 weeks")
      expect(each).not.toContain("Studio AI")
    }

    expect(page).toMatch(/<details class="[^"]*plans-compare[^"]*"><summary/)
    expect(page.match(/role="columnheader"/g)).toHaveLength(1 + 2)
    expect(section).not.toContain("<details")
    expect(section).not.toContain('role="table"')
  })

  it("are all three once both are sold, without what does not work", () => {
    const [page, section] = drawnWith(true, true)

    for (const each of [page, section]) {
      expect(each).toMatch(chooses("Pro", "Capstone Pro"))
      expect(each).toMatch(chooses("AI", "Studio AI"))
      expect(each).toContain("GHS\u00a01,400 for 32 weeks")
      expect(each).not.toMatch(/AI helpers|AI suggestions/)
    }

    expect(page.match(/role="columnheader"/g)).toHaveLength(1 + 3)
  })

  it("leave one main button to each part of a page, and none has more than two words", () => {
    for (const each of drawnWith(true, true)) {
      const names = [
        ...each.matchAll(/<a [^>]*data-slot="button"[^>]*>([^<]*)/g),
      ].map(([, name]) => name!.trim())

      expect(names.length).toBeGreaterThan(2)

      for (const name of names) {
        expect(name.split(" ").length, name).toBeLessThanOrEqual(2)
      }
    }
  })
})

describe("the closing fee", () => {
  const PAYING = /unlocks|split it|Mobile Money|voucher/

  it("says how it is paid only once it can be", async () => {
    const lines = closingFeeLines({ ...whatWorks, closingPayment: true })

    expect(await plansPage()).not.toMatch(PAYING)
    expect(await landing()).not.toMatch(PAYING)

    const open = renderToStaticMarkup(<ClosingFees lines={lines} />)

    for (const line of lines) {
      expect(open).toContain(line)
    }
  })

  it("is on the page before anybody opens or picks something, for a team of four", async () => {
    const words = wordsOf(await plansPage())

    expect(words).toMatch(
      /Research with a linked design GHS 320 4 students, GHS 80 each/
    )
    expect(words).toMatch(/each team GHS 150 4 students, GHS 37\.50 each/)
    expect(words).toMatch(/One project GHS 200 4 students, GHS 50 each/)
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
  it("says no other price than the closing fee of a project and a share of it", async () => {
    expect(pricesOf(wordsOf(await landing()))).toEqual(new Set(["200", "50"]))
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

    // The opening, five pieces of the app, a thesis and a page,
    // then the price and the notice.
    expect(scenes).toHaveLength(1 + 5 + 2 + 2)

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
  it("has the three closing fees and no price of a plan that is not sold", async () => {
    expect(pricesOf(wordsOf(await plansPage()))).toEqual(
      new Set("200 320 150 50 80 37.50".split(" "))
    )
  })

  it("draws a nought for every phase before the last one, and then the fee", async () => {
    const figures = [
      ...(await plansPage()).matchAll(/data-figure="(\d+)"/g),
    ].map(([, figure]) => figure)

    expect(figures).toEqual(["0", "0", "0", "0", "0", "0", "200"])
  })

  it("says what each picture shows once, and nobody can reach one", async () => {
    const drawn = await plansPage()
    const scenes = scenesOf(drawn)

    // The price, then what there is from the first day.
    expect(scenes).toHaveLength(1 + 4)
    expect(drawn).toContain(
      "Every phase before the last one costs nothing. With the last one, Thesis and closing, your team pays GHS 200, once for the project."
    )

    for (const scene of scenes) {
      expect(scene).not.toMatch(
        /<(a|button|h[1-6]|main|nav|header|input|select)\b|<img|role=/
      )
    }

    // Only P1 of the sample is approved.
    expect(wordsOf(scenes[1]!)).toMatch(
      /1 of 7 approved .*Dr\. K\. Mensah-Bonsu Approved P1, 15 Jan 2027/
    )
    expect(wordsOf(scenes[4]!)).toContain("IMHOGEN ACADEMY FREE")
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

it("tells search engines of the website and the demo, at the app's address", () => {
  const address = (path: string) => new URL(path, env.BETTER_AUTH_URL).href

  expect(sitemap().map(({ url }) => url)).toEqual([
    address("/"),
    address("/plans"),
    address("/demo"),
  ])
  expect(robots().sitemap).toBe(address("/sitemap.xml"))
})
