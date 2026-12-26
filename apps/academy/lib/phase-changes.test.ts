import { describe, expect, it } from "vitest"

import type { Workbook } from "@/db/workbook-list"
import {
  changeRefusal,
  heldBy,
  type OpenChange,
  type OpenedPhase,
} from "./phase-changes"

const NOT_APPROVED =
  "This phase is not approved, so it needs no change request."

const REQUESTED = "A change to this phase was already requested."

const FINAL = "This project has its final approval, so it cannot change."

const P1_OPEN = "P1 is open for a change. It must be approved again first."

const phase = (
  workbook: Workbook,
  state: OpenedPhase["state"]
): OpenedPhase => ({ workbook, state })

const change = (
  workbook: Workbook,
  status: OpenChange["status"]
): OpenChange => ({ workbook, status })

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
    expect(changeRefusal({ track: "AC-PD", phases, openChanges }, "02A")).toBe(
      expected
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
    // One a later stage lets a project skip.
    ["02A never opened", [], [], []],
  ])("02B while %s", (_state, first, openChanges, expected) => {
    for (const step of ["submit", "approve"] as const) {
      expect(
        heldBy(
          {
            track: "AC-PD",
            phases: [...first, phase("02B", "open")],
            openChanges,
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
    } as const

    expect(heldBy(facts, "02G", "approve")).toEqual([
      "Decide the change request for P2 first.",
    ])
    expect(heldBy(facts, "02G", "submit")).toEqual([])
    expect(heldBy(facts, "02F", "approve")).toEqual([])
  })
})
