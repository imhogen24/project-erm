// eslint-disable-next-line no-restricted-imports -- React's own, not the app's server/
import { renderToStaticMarkup } from "react-dom/server"
import { expect, test } from "vitest"

import { WebsiteFoot } from "@/components/website/website-foot"
import { siteLinks } from "@/lib/website"
import { footLinks } from "@/lib/website-foot"

const links = footLinks.columns.flatMap((column) => column.links)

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
    links
      .map(({ href }) => href)
      .filter(isOutside)
      .sort()
  ).toEqual([...COMPANY].sort())
})

test("the footer has every page of Academy that stands open to a visitor", () => {
  expect(
    links
      .map(({ href }) => href)
      .filter((href) => !isOutside(href))
      .sort()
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
    ].sort()
  )
})

test("what the footer shares with the top bar has the same name there", () => {
  for (const { name, href } of siteLinks) {
    expect(links).toContainEqual({ name, href })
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

test("the quiet row is there with its first link, and not before", () => {
  const privacy = { name: "Privacy", href: "/privacy" }

  expect(footLinks.row).toEqual([])
  expect(renderToStaticMarkup(<WebsiteFoot />)).not.toContain("look-foot-row")

  expect(renderToStaticMarkup(<WebsiteFoot row={[privacy]} />)).toMatch(
    /look-foot-row.*href="\/privacy"/
  )
})
