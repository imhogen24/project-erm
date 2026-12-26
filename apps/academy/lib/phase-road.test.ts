import { describe, expect, it } from "vitest"

import type { PhaseResult, PhaseState } from "@/db/project-lists"
import type { ServiceTrack } from "@/db/schema"
import type { Workbook } from "@/db/workbook-list"

import { linkedRefusal } from "./linked-projects"
import { heldBy, skipRefusal, type OpenChange } from "./phase-changes"
import {
  opensAfter,
  phasesToSkip,
  roadOf,
  skippedBy,
  skippedPhases,
  type ApprovalInForce,
} from "./phase-road"
import { routes } from "./project-routes"

const track = "AC-RD"

// P5 is 04E.
const workbookOf = (number: number): Workbook =>
  routes[track].phases[number - 1]!.workbook

const numbers = (phases: readonly { number: number }[]) =>
  phases.map(({ number }) => number)

// P1 to P4 are approved.
const phasesWith = (states: Partial<Record<number, PhaseState>>) =>
  routes[track].phases.flatMap(({ number, workbook }) => {
    const state = states[number] ?? (number < 5 ? "approved" : undefined)

    return state ? [{ workbook, state }] : []
  })

const passed = (number: number): ApprovalInForce => ({
  workbook: workbookOf(number),
  result: "not_enough_evidence",
  isThesisOnly: true,
})

const ordinary = (
  number: number,
  result: PhaseResult | null = null
): ApprovalInForce => ({
  workbook: workbookOf(number),
  result,
  isThesisOnly: false,
})

const ALL = [1, 2, 3, 4, 5, 6, 7, 8]

describe("the road, and what is skipped", () => {
  it.each<
    [
      string,
      Partial<Record<number, PhaseState>>,
      ApprovalInForce[],
      number[],
      number[],
    ]
  >([
    ["P1 to P4 ordinary", { 5: "open" }, [], ALL, []],
    [
      "P5 thesis-only",
      { 5: "approved", 8: "open" },
      [passed(5)],
      [1, 2, 3, 4, 5, 8],
      [6, 7],
    ],
    [
      "P5 thesis-only, and P6 was put away",
      { 5: "approved", 6: "skipped", 8: "open" },
      [passed(5)],
      [1, 2, 3, 4, 5, 8],
      [6, 7],
    ],
    [
      "P5 ordinary, P6 thesis-only",
      { 5: "approved", 6: "approved", 8: "open" },
      [ordinary(5), passed(6)],
      [1, 2, 3, 4, 5, 6, 8],
      [7],
    ],
    [
      "P5 and P6 ordinary",
      { 5: "approved", 6: "approved", 7: "open" },
      [ordinary(5), ordinary(6)],
      ALL,
      [],
    ],
    [
      "P5 thesis-only, P6 was approved before",
      { 5: "approved", 6: "approved", 8: "open" },
      [passed(5), ordinary(6)],
      [1, 2, 3, 4, 5, 8],
      [7],
    ],
    [
      "P5 thesis-only and now open for a change",
      { 5: "open", 6: "skipped", 8: "open" },
      [passed(5)],
      [1, 2, 3, 4, 5, 8],
      [6, 7],
    ],
    [
      "P5 approved again, now ordinary; P6 never opened",
      { 5: "approved", 8: "open" },
      [ordinary(5)],
      ALL,
      [],
    ],
  ])("%s", (_, states, approvals, road, skipped) => {
    const project = { track, phases: phasesWith(states), approvals } as const

    expect(numbers(roadOf(project))).toEqual(road)
    expect(numbers(skippedPhases(project))).toEqual(skipped)

    for (const number of skipped) {
      expect(skippedBy(project, workbookOf(number))?.number).toBe(
        approvals.find(({ isThesisOnly }) => isThesisOnly)!.workbook === "04E"
          ? 5
          : 6
      )
    }
  })
})

describe("what opens after an approval", () => {
  it.each<
    [
      string,
      number,
      Partial<Record<number, PhaseState>>,
      ApprovalInForce[],
      number | undefined,
    ]
  >([
    ["P5, ordinary, first time", 5, {}, [ordinary(5)], 6],
    ["P5, thesis-only", 5, {}, [passed(5)], 8],
    [
      "P5 again, ordinary; P6 skipped, P8 open",
      5,
      { 6: "skipped", 8: "open" },
      [ordinary(5)],
      6,
    ],
    ["P5 again, ordinary; P6 open", 5, { 6: "open" }, [ordinary(5)], undefined],
    [
      "P5 again, ordinary; P6 in review",
      5,
      { 6: "in_review" },
      [ordinary(5)],
      undefined,
    ],
    [
      "P5 again, ordinary; P6 approved, P7 skipped",
      5,
      { 6: "approved", 7: "skipped", 8: "open" },
      [ordinary(5), ordinary(6)],
      7,
    ],
    [
      "P5 again, thesis-only; P8 open",
      5,
      { 6: "skipped", 8: "open" },
      [passed(5)],
      undefined,
    ],
    [
      "P6 again, ordinary; P5 thesis-only, P8 open",
      6,
      { 6: "approved", 8: "open" },
      [passed(5), ordinary(6)],
      undefined,
    ],
    [
      "P6 again, thesis-only; P5 thesis-only, P8 open",
      6,
      { 6: "approved", 8: "open" },
      [passed(5), passed(6)],
      undefined,
    ],
  ])("%s", (_, approved, states, approvals, opens) => {
    expect(
      opensAfter(
        {
          track,
          phases: phasesWith({ 5: "approved", ...states }),
          approvals,
        },
        workbookOf(approved)
      )?.number
    ).toBe(opens)
  })

  it.each<ServiceTrack>(["AC-PD", "AC-PR-A", "AC-PR-B", "AC-RD"])(
    "is the next phase of %s, one after the other, and none after the last",
    (route) => {
      const all = routes[route].phases

      for (const [index, { workbook }] of all.entries()) {
        const phases = all
          .slice(0, index + 1)
          .map((phase) => ({ ...phase, state: "approved" as const }))

        expect(
          opensAfter({ track: route, phases, approvals: [] }, workbook)
        ).toBe(all[index + 1])
      }
    }
  )
})

describe("whether the phases in between can be skipped", () => {
  const change = (
    number: number,
    status: OpenChange["status"]
  ): OpenChange => ({ workbook: workbookOf(number), status })

  const CHANGING =
    "P6 is open for a change. Put its approved version back first."

  const WAITING = "P6 waits for your review. Send it back first."

  it.each<[string, Partial<Record<number, PhaseState>>, OpenChange[], string?]>(
    [
      ["P6 never opened", {}, []],
      ["P6 is open", { 6: "open" }, []],
      ["P6 is approved", { 6: "approved" }, []],
      [
        "P6 is approved and a request waits",
        { 6: "approved" },
        [change(6, "requested")],
      ],
      ["P6 is in review", { 6: "in_review" }, [], WAITING],
      ["P7 is in review", { 7: "in_review" }, [], WAITING.replace("P6", "P7")],
      [
        "P6 is open for a change",
        { 6: "open" },
        [change(6, "approved")],
        CHANGING,
      ],
      [
        "P6 is in review for a change",
        { 6: "in_review" },
        [change(6, "approved")],
        CHANGING,
      ],
      [
        "P6 is in review, and P7 is open for a change: the change comes first",
        { 6: "in_review", 7: "open" },
        [change(7, "approved")],
        CHANGING.replace("P6", "P7"),
      ],
      // Neither its own change nor the thesis is in between.
      [
        "only P5 itself is open for a change, and P8 is in review",
        { 5: "in_review", 8: "in_review" },
        [change(5, "approved")],
      ],
    ]
  )("%s", (_, states, openChanges, expected) => {
    expect(
      skipRefusal({ track, phases: phasesWith(states), openChanges }, "04E")
    ).toBe(expected)
  })

  it("puts away only those that are open", () => {
    expect(
      numbers(
        phasesToSkip(
          {
            track,
            phases: phasesWith({
              5: "in_review",
              6: "approved",
              7: "open",
              8: "open",
            }),
          },
          "04E"
        )
      )
    ).toEqual([7])
  })
})

describe("what the road stops", () => {
  const held = (
    states: Partial<Record<number, PhaseState>>,
    approvals: ApprovalInForce[]
  ) =>
    heldBy(
      {
        track,
        phases: phasesWith(states),
        approvals,
        openChanges: [],
        openMarks: [],
      },
      "04H",
      "submit"
    )

  it("nothing, for the thesis after a thesis-only pass", () => {
    expect(
      held({ 5: "approved", 6: "skipped", 8: "open" }, [passed(5)])
    ).toEqual([])
  })

  it("the thesis, once a phase is on the road again, whether or not it opened", () => {
    expect(held({ 5: "approved", 8: "open" }, [ordinary(5)])).toEqual([
      "P6 is not approved yet.",
      "P7 is not approved yet.",
    ])
    expect(
      held({ 5: "approved", 6: "open", 7: "skipped", 8: "open" }, [ordinary(5)])
    ).toEqual(["P6 is not approved yet.", "P7 is not approved yet."])
  })
})

describe("whether a project may feed a linked one", () => {
  const PASS =
    "P5 ended with a thesis-only pass, so this project cannot feed a linked project."

  it.each<[string, ApprovalInForce[], string?]>([
    ["no approval with a result", []],
    ["P5 not enough evidence, thesis-only", [passed(5)], PASS],
    ["P5 not enough evidence, ordinary", [ordinary(5, "not_enough_evidence")]],
    [
      "P6 tests disprove the idea, ordinary",
      [ordinary(6, "disproved")],
      "P6 disproved the idea, so this project cannot feed a linked project.",
    ],
    [
      "P5 not feasible, whatever way it was approved",
      [ordinary(5, "not_feasible")],
      "P5 found the idea not feasible, so this project cannot feed a linked project.",
    ],
    ["P5 approved again as feasible", [ordinary(5)]],
    [
      "P5 and P6, the first says it",
      [ordinary(6, "disproved"), passed(5)],
      PASS,
    ],
  ])("%s", (_, approvals, expected) => {
    expect(linkedRefusal({ track, approvals })).toBe(expected)
  })
})
