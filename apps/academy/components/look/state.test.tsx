import { readFileSync } from "node:fs"

// eslint-disable-next-line no-restricted-imports -- React's own, not the app's server/
import { renderToStaticMarkup } from "react-dom/server"
import { describe, expect, it } from "vitest"

import { LookState, RingSign, StateRing } from "@/components/look/state"
import { rings, shownStateOf, states, wordOf } from "@/lib/states"

const css = readFileSync("app/look-family.css", "utf8")

describe("a state", () => {
  it("is said once, by its word, beside a ring that is not read out", () => {
    const drawn = renderToStaticMarkup(
      <LookState kind="phase" is="in_review" />
    )

    expect(drawn).toContain('data-ring="waiting"')
    expect(drawn).toMatch(/<svg aria-hidden="true"/)
    expect(drawn.match(/In review/g)).toHaveLength(1)
  })

  it("keeps the ring of the state where it says more", () => {
    const drawn = renderToStaticMarkup(
      <LookState kind="signature" is="changed">
        Pending, Changed since signed
      </LookState>
    )

    expect(drawn).toContain('data-ring="sent_back"')
    expect(drawn).toContain("Pending, Changed since signed")
  })

  it("has a ring alone where its word stands elsewhere", () => {
    const drawn = renderToStaticMarkup(<StateRing kind="screen" is="locked" />)

    expect(drawn).toContain('data-ring="locked"')
    expect(drawn).not.toContain(wordOf("screen", "locked"))
  })
})

describe("which state has which ring", () => {
  const ringOf = (kind: keyof typeof states) =>
    Object.fromEntries(
      Object.values(states[kind]).map(({ word, ring }) => [word, ring])
    )

  it("is what the table of the issue says", () => {
    expect(ringOf("phase")).toEqual({
      "Not open yet": "not_open",
      Open: "open",
      "Open for a change": "open",
      "In review": "waiting",
      "Sent back": "sent_back",
      Approved: "approved",
      "Approved, thesis only": "approved",
      Skipped: "skipped",
    })

    expect(ringOf("screen")).toEqual({
      "Not started": "not_started",
      Draft: "open",
      Submitted: "waiting",
      Approved: "approved",
      Locked: "locked",
    })
  })

  it("tells not started, draft and not open yet apart", () => {
    expect(
      new Set([
        shownStateOf("screen", "notStarted").ring,
        shownStateOf("screen", "draft").ring,
        shownStateOf("phase", "not_open").ring,
      ]).size
    ).toBe(3)
  })

  it("is red only for what failed, was refused or is missing", () => {
    const red = Object.entries(states).flatMap(([kind, all]) =>
      Object.values(all)
        .filter(({ ring }) => ring === "failed")
        .map(({ word }) => `${kind}: ${word}`)
    )

    expect(red).toEqual([
      "check: Failed",
      "change: Rejected",
      "minutes: Missing",
    ])

    expect(shownStateOf("check", "not_yet").ring).toBe("open")
  })
})

describe("the rings", () => {
  it.each(rings)("%s is drawn by a rule of its own", (ring) => {
    expect(renderToStaticMarkup(<RingSign ring={ring} />)).toContain(
      `data-ring="${ring}"`
    )

    expect(css).toContain(`[data-ring="${ring}"]`)
  })
})
