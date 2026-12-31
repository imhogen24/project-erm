// eslint-disable-next-line no-restricted-imports -- React's own, not the app's server/
import { renderToStaticMarkup } from "react-dom/server"
import { expect, test } from "vitest"

import { WebsiteFoot } from "@/components/website/website-foot"
import { siteLinks } from "@/lib/website"
import { footLinks, quotesLink } from "@/lib/website-foot"

const links = [
  ...footLinks.columns.flatMap((column) => column.links),
  ...footLinks.row,
]

const isOutside = (href: string) => /^[a-z]+:/.test(href)

// The addresses of the company, as they were on its own website on 30 December 2026.
const COMPANY = [
  "https://www.imhogen.com/",
  "https://www.imhogen.com/blog",
  "https://www.imhogen.com/research-and-development-and-business-improvement",
  "https://www.imhogen.com/tech-and-deployment",
  "https://www.imhogen.com/start-project",
  "https://www.linkedin.com/company/imho-ltd",
  "https://x.com/theimhogen",
  "https://www.instagram.com/theimhogen",
  "https://www.facebook.com/theimhogen",
]

test("a link to another website is one of the company's addresses, to the letter", () => {
  expect(
    links.flatMap(({ href }) => (isOutside(href) ? [href] : [])).sort()
  ).toEqual([...COMPANY].sort())
})

test("the footer has every page of Academy that stands open to a visitor", () => {
  expect(
    links.flatMap(({ href }) => (isOutside(href) ? [] : [href])).sort()
  ).toEqual(
    [
      "/#routes",
      "/plans",
      "/#supervisors",
      "/demo",
      "/sign-in",
      "/sign-up?as=student",
      "/sign-up?as=lecturer",
      "/#hand-in",
      "/plans#closing-fee",
      "/about",
      "/faq",
      "/terms-of-service",
      "/privacy-policy",
      "/delivery-and-refund-policy",
    ].sort()
  )
})

test("what the footer shares with the top bar has the same name there", () => {
  for (const link of siteLinks) {
    expect(links).toContainEqual(link)
  }
})

test("no two links have the same name, and nothing of the company's says it starts a design project", () => {
  expect(new Set(links.map(({ name }) => name)).size).toBe(links.length)

  for (const { name, href } of links) {
    if (isOutside(href)) {
      expect(name).not.toMatch(/start|design project/i)
    }
  }
})

test("About is last in the column Academy, and the row has the questions and the policies", () => {
  expect(footLinks.columns.map(({ links: each }) => each.length)).toEqual([
    5, 5, 5, 4,
  ])
  expect(footLinks.columns[0]!.links.map(({ name }) => name)).toEqual([
    "Routes",
    "Explore",
    "Thesis and portfolio",
    "Supervisors",
    "About",
  ])
  expect(footLinks.row).toEqual([
    { name: "Questions", href: "/faq" },
    { name: "Terms", href: "/terms-of-service" },
    { name: "Privacy", href: "/privacy-policy" },
    { name: "Refunds", href: "/delivery-and-refund-policy" },
  ])
  expect(renderToStaticMarkup(<WebsiteFoot hasQuotes={false} />)).toMatch(
    /look-foot-row.*href="\/faq".*href="\/privacy-policy"/
  )
})

test("Feedback is last in the quiet row, only while there is a quote, and moves no other link", () => {
  const hrefs = (hasQuotes: boolean) =>
    [
      ...renderToStaticMarkup(<WebsiteFoot hasQuotes={hasQuotes} />).matchAll(
        /href="([^"]+)"/g
      ),
    ].map(([, href]) => href)

  expect(quotesLink).toEqual({ name: "Feedback", href: "/feedback" })
  expect(hrefs(false)).not.toContain("/feedback")
  expect(hrefs(true)).toEqual([...hrefs(false), "/feedback"])
  expect(hrefs(true).slice(-2)).toEqual([
    "/delivery-and-refund-policy",
    "/feedback",
  ])
})
