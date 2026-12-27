import { describe, expect, it } from "vitest"

import type { Workbook } from "@/db/workbook-list"
import {
  changeRefusal,
  heldBy,
  type OpenChange,
  type OpenMark,
  type OpenedPhase,
} from "./phase-changes"

const NOT_APPROVED =
  "This phase is not approved, so it needs no change request."

const REQUESTED = "A change to this phase was already requested."

const FINAL = "This project has its final approval, so it cannot change."

const P1_OPEN = "P1 is open for a change. It must be approved again first."

const P1_NOT_APPROVED = "P1 is not approved yet."

const phase = (
  workbook: Workbook,
  state: OpenedPhase["state"]
): OpenedPhase => ({ workbook, state })

const change = (
  workbook: Workbook,
  status: OpenChange["status"]
): OpenChange => ({ workbook, status })

const mark = (
  workbook: Workbook,
  isAnswered: boolean,
  changedIn: Workbook = "02A"
): OpenMark => ({ workbook, changedIn, isAnswered })

const all = (last: OpenedPhase["state"]) => [
  ...(["02A", "02B", "02C", "02D", "02E", "02F"] as const).map((workbook) =>
    phase(workbook, "approved")
  ),
  phase("02G", last),
]

describe("whether a change may be asked for", () => {
  it.each<[string, OpenedPhase[], OpenChange[], string | undefined]>([
    ["approved", [phase("02A", "approved")], [], undefined],
    [
      "approved, and a request waits",
      [phase("02A", "approved")],
      [change("02A", "requested")],
      REQUESTED,
    ],
    ["open", [phase("02A", "open")], [], NOT_APPROVED],
    ["in review", [phase("02A", "in_review")], [], NOT_APPROVED],
    ["not open yet", [], [], NOT_APPROVED],
    ["approved, and so is the last phase", all("approved"), [], FINAL],
    [
      "approved, and the last phase is in review",
      all("in_review"),
      [],
      undefined,
    ],
    [
      "approved, and a request on 02B waits",
      [phase("02A", "approved"), phase("02B", "approved")],
      [change("02B", "requested")],
      undefined,
    ],
    [
      "approved, and 02B is open for a change",
      [phase("02A", "approved"), phase("02B", "open")],
      [change("02B", "approved")],
      undefined,
    ],
  ])("02A is %s", (_state, phases, openChanges, expected) => {
    expect(
      changeRefusal(
        {
          track: "AC-PD",
          phases,
          openChanges,
          approvals: [{ workbook: "02A", result: null, isThesisOnly: false }],
        },
        "02A"
      )
    ).toBe(expected)
  })

  it("not when the phase was approved without being submitted, as no version of it can be kept", () => {
    expect(
      changeRefusal(
        {
          track: "AC-PD",
          phases: [phase("02A", "approved")],
          openChanges: [],
          approvals: [{ workbook: "02B", result: null, isThesisOnly: false }],
        },
        "02A"
      )
    ).toBe(
      "This phase was approved without being submitted, so it cannot be changed."
    )
  })
})

describe("what holds a phase back", () => {
  it.each<[string, OpenedPhase[], OpenChange[], string[]]>([
    [
      "02A is open for a change",
      [phase("02A", "open")],
      [change("02A", "approved")],
      [P1_OPEN],
    ],
    [
      "02A is in review for it",
      [phase("02A", "in_review")],
      [change("02A", "approved")],
      [P1_OPEN],
    ],
    [
      "a change to 02A waits",
      [phase("02A", "approved")],
      [change("02A", "requested")],
      [],
    ],
    ["02A is approved again", [phase("02A", "approved")], [], []],
    ["02A never opened", [], [], [P1_NOT_APPROVED]],
    [
      "02A is open for the first time",
      [phase("02A", "open")],
      [],
      [P1_NOT_APPROVED],
    ],
    ["02A is in review", [phase("02A", "in_review")], [], [P1_NOT_APPROVED]],
  ])("02B while %s", (_state, first, openChanges, expected) => {
    for (const step of ["submit", "approve"] as const) {
      expect(
        heldBy(
          {
            track: "AC-PD",
            phases: [...first, phase("02B", "open")],
            openChanges,
            openMarks: [],
            approvals: [],
          },
          "02B",
          step
        )
      ).toEqual(expected)
    }
  })

  it("is never a later phase", () => {
    expect(
      heldBy(
        {
          track: "AC-PD",
          phases: [phase("02A", "open"), phase("02B", "open")],
          openChanges: [],
          // Nor a mark on another phase, for any phase but the last.
          openMarks: [mark("02B", false)],
          approvals: [],
        },
        "02A",
        "submit"
      )
    ).toEqual([])
  })

  it("is for the approval of the last phase also a request that waits", () => {
    const facts = {
      track: "AC-PD",
      phases: all("in_review"),
      openChanges: [change("02B", "requested")],
      openMarks: [],
      approvals: [],
    } as const

    expect(heldBy(facts, "02G", "approve")).toEqual([
      "Decide the change request for P2 first.",
    ])
    expect(heldBy(facts, "02G", "submit")).toEqual([])
    expect(heldBy(facts, "02F", "approve")).toEqual([])
  })
})

const P1_CHANGED = "Data from P1 changed. Say what you checked first."

const P2_UNSETTLED = "P2 used data that changed. Settle it first."

describe("what a mark stops", () => {
  it.each<[string, Workbook, OpenMark[], string[]]>([
    ["02B, its own not answered", "02B", [mark("02B", false)], [P1_CHANGED]],
    ["02B, its own answered", "02B", [mark("02B", true)], []],
    [
      "02B, one of its two not answered",
      "02B",
      [mark("02B", true), mark("02B", false)],
      [P1_CHANGED],
    ],
    ["02C, one on 02B not answered", "02C", [mark("02B", false)], []],
    [
      "02C, two not answered, from two phases",
      "02C",
      [mark("02C", false, "02B"), mark("02C", false)],
      [P1_CHANGED, "Data from P2 changed. Say what you checked first."],
    ],
    [
      "the last, its own not answered",
      "02G",
      [mark("02G", false)],
      [P1_CHANGED],
    ],
    ["the last, its own answered", "02G", [mark("02G", true)], []],
    [
      "the last, one on 02B not answered",
      "02G",
      [mark("02B", false)],
      [P2_UNSETTLED],
    ],
    // Answered is not settled: the supervisor has not agreed.
    [
      "the last, one on 02B answered",
      "02G",
      [mark("02B", true), mark("02B", true)],
      [P2_UNSETTLED],
    ],
  ])("%s", (_which, workbook, openMarks, expected) => {
    for (const step of ["submit", "approve"] as const) {
      expect(
        heldBy(
          {
            track: "AC-PD",
            phases: all("in_review"),
            openChanges: [],
            openMarks,
            approvals: [],
          },
          workbook,
          step
        )
      ).toEqual(expected)
    }
  })
})
