import { renderToStaticMarkup } from "react-dom/server"
import { beforeEach, describe, expect, it, vi } from "vitest"

import AboutRoute, { metadata as aboutMetadata } from "@/app/about/page"
import RefundsRoute, {
  metadata as refundsMetadata,
} from "@/app/delivery-and-refund-policy/page"
import QuestionsRoute, { metadata as questionsMetadata } from "@/app/faq/page"
import PrivacyRoute, {
  metadata as privacyMetadata,
} from "@/app/privacy-policy/page"
import TermsRoute, {
  metadata as termsMetadata,
} from "@/app/terms-of-service/page"
import { TextPage } from "@/components/website/text-page"
import {
  closingFees,
  ghsText,
  LEAST_DEPARTMENT_TEAMS,
  shareOf,
} from "@/lib/closing-fee"
import { PAYMENT_EXPIRES_AFTER_HOURS } from "@/lib/payment-expiry"
import { paidPlans, passLengths, planPrices } from "@/lib/plan-prices"
import { routes } from "@/lib/project-routes"
import { roleNames } from "@/lib/role-names"
import { privacyPage } from "@/lib/texts/privacy"
import { questionsPage } from "@/lib/texts/questions"
import type { TextPageContent } from "@/lib/texts/text-page"
import { whatWorks } from "@/lib/website"
import { themeOf, websiteTheme } from "@/lib/website-theme"
import { SILENT_AFTER_WORKING_DAYS } from "@/lib/working-days"
import { ASKED_FOR_MS } from "@/server/closing-fee/payment-rows"
import { withDatabase } from "@/server/database"

// A page of text only asks whether there is a quote to link to, and is drawn without that
// link when the database does not answer.
const draw = (page: () => React.ReactElement | Promise<React.ReactElement>) =>
  withDatabase(
    () => {
      throw new Error("The database does not answer")
    },
    async () => renderToStaticMarkup(await page())
  )

beforeEach(() => {
  vi.spyOn(console, "error").mockImplementation(() => undefined)
})

const drawText = (content: TextPageContent) =>
  draw(() => <TextPage content={content} hasQuotes={false} />)

const wordsOf = (drawn: string) =>
  drawn
    .replace(/<[^>]+>/g, " ")
    .replaceAll("&#x27;", "'")
    .replaceAll("&amp;", "&")
    .replace(/\s+/g, " ")

const about = () => draw(AboutRoute)

const faq = () => draw(QuestionsRoute)

const terms = () => draw(TermsRoute)

const privacy = () => draw(PrivacyRoute)

const refunds = () => draw(RefundsRoute)

const pages = [
  ["/about", about, aboutMetadata],
  ["/faq", faq, questionsMetadata],
  ["/terms-of-service", terms, termsMetadata],
  ["/privacy-policy", privacy, privacyMetadata],
  ["/delivery-and-refund-policy", refunds, refundsMetadata],
] as const

const questionsWith = (closingPayment: boolean) =>
  drawText(questionsPage({ ...whatWorks, closingPayment }))

describe.each(pages)("the page %s", (path, html) => {
  it("says no internal code, no line of a document about itself and no dollars", async () => {
    // The company's email address and the names of standards are no codes, and the question at
    // the end of /faq has the words of the document, and a script of React's.
    const words = wordsOf(
      (await html()).replace(/<(form|script)\b[^]*?<\/\1>/g, "")
    )

    const codes = Object.keys(roleNames).filter((role) =>
      /^[A-Z]{2,3}$/.test(role)
    )

    expect(words.match(new RegExp(`\\b(${codes.join("|")})\\b`))).toBeNull()
    expect(words).not.toMatch(
      /\b(AC0|AC-\w+|CL3|P[1-8]|FEE-\d+|CHK-\d+|(AG|PG|RG)-\d|ARC-\d+|DEPT_ADMIN|ASSOC_ADMIN|IMHOGEN_ADMIN|SETTLED|PARTIAL_PAID)\b/
    )
    expect(words).not.toMatch(
      /\[Insert|Target Route|Effortmark|Rating|Helpful|Data Controller|Giesecke|Defense Pack|Accept All|Reject All|admin@|\$|USD/i
    )
  })

  it("has one h1, skips no level of heading, and an address for every section", async () => {
    const drawn = await html()

    const levels = [...drawn.matchAll(/<h([1-6])\b/g)].map(([, each]) =>
      Number(each)
    )

    expect(levels.filter((level) => level === 1)).toHaveLength(1)

    for (const [index, level] of levels.entries()) {
      expect(level).toBeLessThanOrEqual((levels[index - 1] ?? 0) + 1)
    }

    const ids = [...drawn.matchAll(/ id="([^"]+)"/g)].map(([, id]) => id)

    expect(new Set(ids).size).toBe(ids.length)

    for (const [, id] of drawn.matchAll(/href="#([^"]+)"/g)) {
      expect(ids).toContain(id)
    }
  })

  it("has the contact details, the website's look, and nothing to fill in", async () => {
    const drawn = await html()

    expect(drawn).toContain('href="mailto:academy@imhogen.com"')
    expect(wordsOf(drawn)).toContain(
      "IMHOGEN LTD, KBI, KNUST Commercial Area, Kumasi, Ghana"
    )
    expect(drawn).not.toMatch(/<(textarea|iframe)\b/)
    // Only the questions ask something: whether the page helped.
    expect(drawn.match(/<form\b/g)?.length ?? 0).toBe(path === "/faq" ? 1 : 0)

    if (path !== "/faq") {
      expect(drawn).not.toMatch(/<(input|script)\b/)
    }

    expect(drawn).not.toContain('href="/feedback"')
    expect(themeOf(path)).toBe(websiteTheme)
  })
})

it("gives each page a title and a description of its own", () => {
  for (const key of ["title", "description"] as const) {
    expect(new Set(pages.map(([, , each]) => each[key])).size).toBe(5)
  }
})

it("shows the day each policy took effect, and a link to the others", async () => {
  for (const html of [terms, privacy, refunds]) {
    expect(await html()).toMatch(
      /In effect from <time dateTime="\d{4}-\d\d-\d\d">\d+ \w+ \d{4}</
    )
  }

  const words = /class="text-page-words"[^]*<footer/

  const partOf = async (html: () => Promise<string>) =>
    words.exec(await html())![0].split("<footer")[0]!

  expect(await partOf(terms)).toMatch(
    /"\/privacy-policy"[^]*"\/delivery-and-refund-policy"/
  )
  expect(await partOf(privacy)).toMatch(
    /"\/terms-of-service"[^]*"\/delivery-and-refund-policy"/
  )
  expect(await partOf(refunds)).toMatch(
    /"\/terms-of-service"[^]*"\/privacy-policy"/
  )
})

describe("the numbers on the pages", () => {
  it("are the prices of the code", async () => {
    for (const html of [faq, terms]) {
      const words = wordsOf(await html())

      for (const fee of [closingFees.project, closingFees.researchWithDesign]) {
        expect(words).toContain(ghsText(fee))
      }

      for (const plan of paidPlans) {
        for (const weeks of passLengths) {
          expect(words).toContain(
            `${ghsText(planPrices[plan][weeks])} for ${weeks} weeks`
          )
        }
      }

      expect(words).toContain(
        `After ${SILENT_AFTER_WORKING_DAYS} working days without an answer`
      )
    }

    const words = wordsOf(await terms())

    expect(words).toContain(
      `at least ${LEAST_DEPARTMENT_TEAMS} teams pays ${ghsText(closingFees.departmentTeam)} a team`
    )
  })

  it("are the hours after which the server lets a payment expire", async () => {
    expect(ASKED_FOR_MS).toBe(PAYMENT_EXPIRES_AFTER_HOURS * 60 * 60 * 1000)

    const expires = `expires after ${ASKED_FOR_MS / 3_600_000} hours`

    expect(wordsOf(await refunds())).toContain(expires)
    expect(wordsOf(await questionsWith(true))).toContain(expires)
  })

  it("are the phases of each route", async () => {
    for (const { name, phases } of Object.values(routes)) {
      expect(wordsOf(await terms())).toContain(
        `${name} (${phases.length} phases)`
      )

      for (const html of [about, faq]) {
        expect(wordsOf(await html())).toMatch(
          new RegExp(`${name} [^.]+\\. ${phases.length} phases\\.`)
        )
      }
    }
  })
})

it("ends no line between a number and the word it counts", async () => {
  for (const html of [
    about,
    terms,
    privacy,
    refunds,
    () => questionsWith(true),
  ]) {
    const text = (await html()).split('class="text-page-words"')[1]!

    expect(text.split("<footer")[0]).not.toMatch(/>[^<]*\d [a-z]/)
  }

  expect(await faq()).toContain("7\u00a0phases.")
})

it("answers how to pay and how to split only while a team can pay in Academy", async () => {
  const PAYING = /How do we pay|team split/

  expect(wordsOf(await questionsWith(false))).not.toMatch(PAYING)

  const open = wordsOf(await questionsWith(true))

  expect(open).toMatch(/How do we pay the closing fee/)
  expect(open).toMatch(/Can our four-person team split the GHS 200/)
  expect(open).toContain(`pays ${ghsText(shareOf(closingFees.project))}`)

  // The fee and the prices are always said.
  expect(wordsOf(await questionsWith(false))).toContain("GHS 200")
})

it("says in the terms and the privacy policy that work is reused only if every student agreed", async () => {
  for (const html of [terms, privacy]) {
    expect(wordsOf(await html())).toContain(
      "only if every student on the team has agreed to it in Academy, and only after names, contact details, the institution and the host company's data are removed"
    )
  }
})

it("speaks of the AI in the privacy policy only when requests go to Anthropic", async () => {
  const drawn = async (asksAi: boolean) =>
    wordsOf(await drawText(privacyPage({ asksAi })))

  expect(await drawn(false)).not.toMatch(/Anthropic|AI helper|transcript/)

  const shown = await drawn(true)

  expect(shown).toMatch(/5\. AI helpers/)
  expect(shown).toMatch(/Anthropic/)
  expect(shown).toMatch(
    /text of the minutes, the transcript .* and the names and roles of the team/
  )

  expect(shown).toContain(
    "Academy does not store the transcript, only the short quote from the minutes or the transcript that a suggestion rests on."
  )

  // The tests have no key.
  expect(wordsOf(await privacy())).not.toMatch(/Anthropic/)
})

it("keeps the promises about refunds", async () => {
  const words = wordsOf(await refunds())

  for (const promise of [
    "within 14 calendar days",
    "Charged twice",
    "more than 48 hours",
    "before the fee is paid in full",
    "within 5 to 10 business days",
    "Within 1 business day",
    "IGA-2026-001",
  ]) {
    expect(words).toContain(promise)
  }
})

it("asks at the end of the questions whether the page helped, before the contact details", async () => {
  const html = await faq()
  const asked = html.indexOf("Was this page helpful?")

  expect(asked).toBeGreaterThan(html.indexOf('id="silent-supervisor"'))
  expect(asked).toBeLessThan(html.indexOf('<section id="contact"'))
  expect(
    [
      ...html.matchAll(
        /<button[^>]*value="(\w+)"[^>]*name="answer"[^>]*>([^<]+)</g
      ),
    ].map(([, value, name]) => [value, name])
  ).toEqual([
    ["helpful", "Helpful"],
    ["partly_helpful", "Partly helpful"],
    ["unhelpful", "Unhelpful"],
  ])
})
