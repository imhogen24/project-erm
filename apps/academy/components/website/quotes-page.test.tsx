// eslint-disable-next-line no-restricted-imports -- React's own, not the app's server/
import { renderToStaticMarkup } from "react-dom/server"
import { expect, it } from "vitest"

import { quoteSize, type PublicQuote } from "@/lib/public-quote"

import { QuotesPage } from "./quotes-page"

const quote: PublicQuote = {
  quote: "The checks before we submit showed us two <b>missing</b> loads.",
  role: "Student",
  institution: "Mechanical at KNUST — Kwame Nkrumah Univ. of Science & Tech",
  part: "Product design",
  portfolioHref: "/p/abcdefgh2345",
}

const draw = (quotes: PublicQuote[]) =>
  renderToStaticMarkup(<QuotesPage quotes={quotes} />)

it("marks each up as a quotation with its source, in plain text", () => {
  const html = draw([quote])

  expect(html).toMatch(
    /<figure[^>]*><blockquote[^>]*><p>“The checks[^<]+&lt;b&gt;missing&lt;\/b&gt; loads\.”<\/p><\/blockquote><figcaption/
  )
  expect(html).toContain(">Student<")
  expect(html).toContain("Science &amp; Tech<")
  expect(html).toContain(">Product design<")
  expect(html).toMatch(/href="\/p\/abcdefgh2345"[^>]*>View project</)
})

it("has one main button, a way to give feedback, and only what a quote has", () => {
  const html = draw([{ quote: "It works.", role: "Supervisor" }])
  const main = html.slice(html.indexOf("<main>"), html.indexOf("</main>"))

  expect(main.match(/data-variant="default"/g)).toHaveLength(1)
  expect(main).toMatch(/href="\/sign-up\?as=student"[^>]*>Start Project</)
  expect(main).toMatch(/href="\/feedback\/give"[^>]*>Give feedback</)
  expect(main).not.toContain("View project")
  expect(main.match(/<h1/g)).toHaveLength(1)
  // The role alone.
  expect(main).toMatch(
    /<figcaption[^>]*><div[^>]*><p[^>]*>Supervisor<\/p><\/div><\/figcaption>/
  )
})

it("draws fifty, the first alone on the sheet", () => {
  const html = draw(Array.from({ length: 50 }, () => quote))

  expect(html.match(/<figure/g)).toHaveLength(50)
  expect(html.match(/class="quote-sheet"/g)).toHaveLength(1)
})

it("sets a shorter quote larger, up to 600 characters", () => {
  expect(
    [14, 60, 150, 300, 602].map((length) => quoteSize("a".repeat(length)))
  ).toEqual(["poster", "large", "medium", "small", "text"])
})
