// eslint-disable-next-line no-restricted-imports -- React's own, not the app's server/
import { renderToStaticMarkup } from "react-dom/server"
import type { ComponentProps } from "react"
import { describe, expect, it } from "vitest"

import { ChangesBox } from "./change-boxes"
import { SignOffBox, type SignOff } from "./phase-boxes"
import { KeptScreensBox } from "./version-boxes"

const ringsOf = (html: string) =>
  [...html.matchAll(/data-ring="(\w+)"/g)].map(([, ring]) => ring)

const signOff = (row: Partial<SignOff>) =>
  renderToStaticMarkup(
    <SignOffBox
      rows={[
        {
          key: "DL",
          role: "DL Design Lead",
          names: [],
          signsFor: "-",
          decision: "Pending",
          isChanged: false,
          ...row,
        },
      ]}
    />
  )

describe("a row of Sign-off nobody holds any more", () => {
  it("has the loose ring of an empty place and says that it is pending", () => {
    const html = signOff({})

    expect(ringsOf(html)).toEqual(["nobody"])
    expect(html).toContain("Pending")
    expect(html).not.toContain("Changed since signed")
  })

  it("still says that the work changed since it was signed, with one ring", () => {
    const html = signOff({ isChanged: true })

    expect(ringsOf(html)).toEqual(["sent_back"])
    expect(html).toContain("Pending")
    expect(html).toContain("Changed since signed")
  })
})

describe("the screens of an approved phase", () => {
  const drawn = (isApproved: boolean) =>
    renderToStaticMarkup(
      <KeptScreensBox
        screens={[{ toolId: "02A-D1.1", name: "Design Brief" }]}
        hrefOf={(toolId) => `/shared/${toolId}`}
        isApproved={isApproved}
      />
    )

  it("say in words what their ring says", () => {
    expect(ringsOf(drawn(true))).toEqual(["approved"])
    expect(drawn(true)).toContain("Approved")
    expect(ringsOf(drawn(false))).toEqual(["locked"])
    expect(drawn(false)).toContain("Locked")
  })
})

describe("a request to change a phase", () => {
  const asked = {
    id: "1",
    askedAt: new Date("2026-12-20T09:00:00Z"),
    askedBy: "Kofi Annan",
    reason: "The hopper is too small.",
    screens: [{ toolId: "02A-D1.1", name: "Design Brief" }],
  }

  const drawn = (
    more: Partial<ComponentProps<typeof ChangesBox>["changes"][number]>
  ) => renderToStaticMarkup(<ChangesBox changes={[{ ...asked, ...more }]} />)

  it("has one ring before it, with its word at the end", () => {
    expect(ringsOf(drawn({}))).toEqual(["waiting"])
    expect(drawn({})).toContain("Waiting")

    const open = drawn({
      decided: {
        as: "approved",
        at: new Date("2026-12-22T09:00:00Z"),
        by: "Dr. Owusu",
      },
      result: { kind: "open" },
    })

    expect(ringsOf(open)).toEqual(["approved"])
    expect(open).toContain("Approved")
    expect(open).toContain("22 Dec 2026, by Dr. Owusu")
    expect(open).toContain("Open for a change")
  })
})
