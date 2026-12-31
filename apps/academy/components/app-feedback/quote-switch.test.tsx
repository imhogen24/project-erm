import { AppRouterContext } from "next/dist/shared/lib/app-router-context.shared-runtime"
import { PathnameContext } from "next/dist/shared/lib/hooks-client-context.shared-runtime"
import type { ReactNode } from "react"
// eslint-disable-next-line no-restricted-imports -- React's own, not the app's server/
import { renderToStaticMarkup } from "react-dom/server"
import { describe, expect, it } from "vitest"

import type { OpenedFeedback, OwnFeedback } from "@/lib/app-feedback"

import { FeedbackButtons, OpenedFeedbackParts } from "./opened-feedback"
import { OwnFeedbackBox } from "./own-feedback"

const nothing = () => undefined

const router = {
  back: nothing,
  forward: nothing,
  refresh: nothing,
  push: nothing,
  replace: nothing,
  prefetch: nothing,
}

const draw = (node: ReactNode) =>
  renderToStaticMarkup(
    <AppRouterContext.Provider value={router}>
      <PathnameContext.Provider value="/feedback/give">
        {node}
      </PathnameContext.Provider>
    </AppRouterContext.Provider>
  )

const shown = {
  id: "1",
  rating: 4,
  role: "student",
  part: "product_design",
  worksWell: "The checks",
  toImprove: "",
  sentAt: new Date("2026-12-14T10:00:00Z"),
} as const

const own = (quote?: OwnFeedback["quote"]) =>
  draw(<OwnFeedbackBox feedback={[{ ...shown, quote }]} />)

const opened = (quote?: OpenedFeedback["quote"], isNew = true) => {
  const feedback: OpenedFeedback = {
    ...shown,
    writer: { name: "Kwaku Boateng", email: "kwaku@university.example" },
    state: isNew ? "new" : "reviewed",
    history: [],
    quote,
  }

  return draw(
    <>
      <FeedbackButtons feedback={feedback} />
      <OpenedFeedbackParts feedback={feedback} />
    </>
  )
}

const buttonsIn = (html: string) =>
  [...html.matchAll(/<button[^>]*>([^<]+)</g)].map(([, words]) => words)

describe("without the switch", () => {
  it("no screen names a quote", () => {
    for (const html of [own(), opened()]) {
      expect(html).not.toMatch(/quote|permission|publish|on the website/i)
    }

    expect(own()).toContain("4 Mildly agree")
    expect(buttonsIn(opened())).toEqual(["Mark as reviewed"])
  })
})

describe("with the switch", () => {
  it("the writer sees where the quote stands, and one button that fits", () => {
    expect(buttonsIn(own({ state: "none", mayAllow: true }))).toEqual([
      "Allow quote",
    ])
    expect(buttonsIn(own({ state: "none", mayAllow: false }))).toEqual([])
    expect(own({ state: "allowed", mayAllow: true })).toContain(
      "Allowed, not published"
    )

    const published = own({
      state: "published",
      mayAllow: true,
      words: "The checks",
    })

    expect(published).toContain("“The checks”")
    expect(buttonsIn(published)).toEqual(["Take back"])
  })

  it("staff can publish only what may be, and read why not", () => {
    const beside = "Student"

    expect(buttonsIn(opened({ allowed: true, beside }, false))).toEqual([
      "Publish quote",
    ])
    expect(buttonsIn(opened({ allowed: false, beside }, false))).toEqual([])

    const whyNot = "The team's supervisor is not confirmed yet."
    const refused = opened({ allowed: true, beside, whyNot }, false)

    expect(buttonsIn(refused)).toEqual([])
    expect(refused).toContain("supervisor is not confirmed yet.")
    expect(
      buttonsIn(opened({ allowed: true, beside, words: "The checks" }, false))
    ).toEqual(["Take off"])
  })
})

it("has no label for a text nobody wrote", () => {
  expect(own()).toMatch(
    /data-empty="true"[^>]*>(<[^>]+>)*What needs to improve/
  )
})
