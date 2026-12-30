import { describe, expect, it } from "vitest"

import {
  holdsOf,
  missingToApprove,
  missingToPass,
  missingToSubmit,
  type PhaseWorkShown,
} from "@/lib/phase-missing"

const of = { projectId: "p", workbook: "02B" } as const

const signed = (key: string, role: string) => ({
  key,
  role,
  names: ["Esi Mansah"],
  decision: "Approved",
  isChanged: false,
  isVacant: false,
})

const done: PhaseWorkShown = {
  holds: [],
  screens: [
    { toolId: "02B-P2.1", name: "Functions", state: "draft", wrong: 0 },
  ],
  checks: [{ id: "G-2.1", check: "Every function has a solution" }],
  releases: [{ id: "REL-01", deliverable: "Drawings", isChecked: true }],
  signOffs: [
    signed("PL", "PL Project Lead"),
    signed("DE", "DE Design Lead"),
    { ...signed("SUP", "SUP Supervisor"), decision: "Pending" },
  ],
}

const missing = (change: Partial<PhaseWorkShown>) =>
  missingToSubmit(of, { ...done, ...change })

const role = (change: Partial<PhaseWorkShown["signOffs"][number]>) => [
  signed("PL", "PL Project Lead"),
  { ...signed("DE", "DE Design Lead"), decision: "Pending", ...change },
]

describe("why Submit for review is off", () => {
  it("says nothing once nothing is missing", () => {
    expect(missing({})).toEqual([])
  })

  it("names the first screen with answers missing, leads to the first of them, and counts the others", () => {
    const [screen] = done.screens
    const first = { place: "functions.3.unit", name: "Functions, F-04, Unit" }

    expect(
      missing({
        screens: [
          { ...screen!, wrong: 1, first },
          { ...screen!, toolId: "02B-P2.2", state: "notStarted" },
          { ...screen!, toolId: "02B-P2.3", wrong: 2 },
        ],
      })
    ).toEqual([
      {
        what: "P2.1 Functions",
        detail: "1 answer missing: Functions, F-04, Unit",
        href: "/projects/p/tools/02B-P2.1?missing=functions.3.unit",
      },
      {
        what: "2 more screens",
        detail: "1 not started, 2 answers missing",
        href: "#screens",
      },
    ])
    // One nobody began says so by its state, and so do several.
    expect(
      missing({
        screens: ["02B-P2.1", "02B-P2.2", "02B-P2.3"].map((toolId) => ({
          ...screen!,
          toolId,
          state: "notStarted" as const,
        })),
      }).map(({ detail, isNotStarted }) => [detail, isNotStarted])
    ).toEqual([
      [undefined, true],
      [undefined, true],
    ])
    expect(missing({ screens: [{ ...screen!, wrong: 5, first }] })).toEqual([
      {
        what: "P2.1 Functions",
        detail: "5 answers missing, the first is Functions, F-04, Unit",
        href: "/projects/p/tools/02B-P2.1?missing=functions.3.unit",
      },
    ])
  })

  it("names a check that fails", () => {
    expect(
      missing({ checks: [{ ...done.checks[0]!, problem: "One has none." }] })
    ).toEqual([
      {
        what: "1 check fails",
        detail: "G-2.1 Every function has a solution",
        href: "#check-row-G-2.1",
      },
    ])
  })

  it("names a document that is not ticked", () => {
    expect(
      missing({ releases: [{ ...done.releases[0]!, isChecked: false }] })
    ).toEqual([
      {
        what: "1 document is not ticked",
        detail: "REL-01",
        href: "#release-list",
      },
    ])
  })

  it("names a signature that is missing, and one that no longer counts", () => {
    expect(missing({ signOffs: role({}) })).toEqual([
      {
        what: "1 signature is missing",
        detail: "DE Design Lead",
        href: "#sign-off",
      },
    ])
    expect(missing({ signOffs: role({ isChanged: true }) })).toEqual([
      {
        what: "1 signature no longer counts, as the work changed",
        detail: "DE Design Lead",
        href: "#sign-off",
      },
    ])
  })

  it("names a role nobody holds, on the page Team, and asks it for no signature", () => {
    expect(missing({ signOffs: role({ isVacant: true }) })).toEqual([
      {
        what: "Nobody is DE Design Lead",
        detail: "The project lead can give someone the role",
        href: "/projects/p/team",
      },
    ])
  })

  it("says that no supervisor is confirmed, on the page Team", () => {
    const problem = "No supervisor is confirmed yet."

    expect(
      missing({
        signOffs: [{ ...signed("SUP", "SUP Supervisor"), names: [], problem }],
      })
    ).toEqual([{ what: problem, href: "/projects/p/team" }])
  })

  it("gives each sentence that holds the phase back the place it is settled", () => {
    expect(
      holdsOf(of, [
        {
          why: "P1 is not approved yet.",
          at: { on: "phase", workbook: "02A" },
        },
        { why: "Data changed.", at: { on: "marks", workbook: "02B" } },
        { why: "Decide it.", at: { on: "request", workbook: "02A" } },
        { why: "Pay it.", at: { on: "closingFee" } },
      ]).map(({ href }) => href)
    ).toEqual([
      "/projects/p/phases/02A",
      "#data-that-changed",
      "/projects/p/phases/02A#change-requested",
      "/projects/p/closing-fee",
    ])
  })
})

describe("why Submit for a thesis-only pass is off", () => {
  it("says the server's reason, but not that a check fails", () => {
    const failed = [{ ...done.checks[0]!, problem: "One has none." }]

    expect(missingToPass(of, { ...done, checks: failed })).toEqual([])
    expect(
      missingToPass(of, {
        ...done,
        checks: failed,
        refusal: "Explain TST-01 first.",
      })
    ).toEqual([{ what: "Explain TST-01 first.", href: "#failed-tests" }])
  })
})

describe("why Approve is off", () => {
  it("says so only while the minutes this phase needs are missing or not ready", () => {
    expect(missingToApprove(of, undefined)).toEqual([])
    expect(
      missingToApprove(of, {
        needed: "MIN_TECH_REVIEW",
        neededName: "Technical review",
        isReady: false,
        problems: [],
      })
    ).toEqual([
      {
        what: "The review minutes are missing",
        detail: undefined,
        href: "#review-minutes",
      },
    ])
  })
})
