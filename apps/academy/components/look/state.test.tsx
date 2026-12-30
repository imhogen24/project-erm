import { readFileSync } from "node:fs"

// eslint-disable-next-line no-restricted-imports -- React's own, not the app's server/
import { renderToStaticMarkup } from "react-dom/server"
import { describe, expect, it } from "vitest"

import { LookState, RingSign, StateRing } from "@/components/look/state"
import { signOffs } from "@/lib/minutes/sign-off"
import {
  rings,
  shownStateOf,
  signatureRing,
  states,
  wordOf,
} from "@/lib/states"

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

  // The table of the issue that moved the rest of the screens, by the words people see.
  it.each([
    ["open", "calendar", ["Draft"]],
    ["open", "meeting_minutes", ["Draft"]],
    ["open", "email", ["Draft"]],
    ["open", "meeting", ["Planned", "Not confirmed"]],
    ["open", "task", ["Open", "In progress"]],
    ["open", "chapter", ["Drafting"]],
    ["open", "feedback", ["Open", "Asked again"]],
    ["open", "test_plan", ["Not approved yet"]],
    ["open", "payment", ["Not paid", "Part paid"]],
    ["open", "closing_fee", ["Not paid", "Part paid"]],
    ["open", "voucher", ["Active"]],
    ["open", "linked", ["Started"]],
    // The same word as a screen's has the same ring.
    ["not_started", "chapter", ["Not started"]],
    ["not_started", "screen", ["Not started"]],
    ["waiting", "invitation", ["Pending"]],
    ["waiting", "calendar", ["Waiting for the supervisor"]],
    ["waiting", "chapter_review", ["Waiting for the supervisor"]],
    ["waiting", "test_plan", ["Waits for the supervisor"]],
    ["waiting", "meeting_minutes", ["Finalized"]],
    ["waiting", "feedback", ["Answered"]],
    ["waiting", "email", ["Sending"]],
    ["waiting", "share", ["Waiting", "Checking"]],
    ["waiting", "refund", ["On its way"]],
    ["waiting", "linked", ["Waiting"]],
    ["sent_back", "calendar", ["Sent back"]],
    [
      "sent_back",
      "chapter_review",
      ["Revisions needed", "Changed since approved"],
    ],
    ["sent_back", "test_plan", ["Changes asked", "Changed after approval"]],
    ["failed", "email", ["Not sent"]],
    ["failed", "meeting_invitation", ["Not sent"]],
    ["failed", "refund", ["Failed"]],
    ["failed", "invitation", ["Declined"]],
    ["failed", "supervisor", ["Refused"]],
    ["approved", "invitation", ["Accepted"]],
    ["approved", "calendar", ["Agreed"]],
    ["approved", "meeting_minutes", ["Approved"]],
    ["approved", "chapter_review", ["Approved"]],
    ["approved", "test_plan", ["Approved"]],
    ["approved", "meeting", ["Confirmed", "Took place"]],
    ["approved", "supervisor", ["Confirmed"]],
    ["approved", "task", ["Resolved"]],
    ["approved", "feedback", ["Closed"]],
    ["approved", "chapter", ["Ready"]],
    ["approved", "email", ["Sent"]],
    ["approved", "payment", ["Paid"]],
    ["approved", "share", ["Paid"]],
    ["approved", "refund", ["Refunded", "Paid back by hand"]],
    ["approved", "linked", ["Finished"]],
    ["skipped", "meeting", ["Cancelled"]],
    ["skipped", "invitation", ["Withdrawn"]],
    ["skipped", "voucher", ["Expired", "Stopped", "Used up"]],
    ["skipped", "calendar", ["Replaced"]],
    ["skipped", "chapter", ["Left out"]],
    ["skipped", "closing_fee", ["Nothing to pay"]],
    ["skipped", "payment", ["Ended", "Refunded"]],
    // Over without being done, unlike a point of feedback that is closed.
    ["skipped", "project", ["Closed"]],
    ["nobody", "place", ["Nobody yet"]],
  ] as const)("is %s for the %s: %j", (ring, kind, words) => {
    expect(ringOf(kind)).toMatchObject(
      Object.fromEntries(words.map((word) => [word, ring]))
    )
  })

  it("has the ring of a signature for each sign-off of the minutes", () => {
    expect(signOffs.map((said) => [said, signatureRing(said)])).toEqual([
      ["Approved", "approved"],
      ["Revision Req", "sent_back"],
      ["Pending", "waiting"],
    ])
    expect(signatureRing("Revision Required")).toBe("sent_back")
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
      "decision: Change rejected",
      "change: Rejected",
      "minutes: Missing",
      "meeting_invitation: Not sent",
      "email: Not sent",
      "invitation: Declined",
      "supervisor: Not confirmed",
      "supervisor: Refused",
      "supervisor: Declined",
      "supervisor: Not replaced",
      "refund: Failed",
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
