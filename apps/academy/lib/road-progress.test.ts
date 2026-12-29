import { describe, expect, it } from "vitest"

import type { ShownPhaseState } from "@/lib/phase-state"
import { routes } from "@/lib/project-routes"
import {
  opensNext,
  phasesOnRoad,
  progressOf,
  type OpenedState,
} from "@/lib/road-progress"

const track = "AC-PD"

// The states of the phases that opened, from P1 on.
const opened = (
  states: ShownPhaseState[],
  thesisOnly?: number
): OpenedState[] =>
  states.map((state, index) => ({
    workbook: routes[track].phases[index]!.workbook,
    state,
    isThesisOnly: index + 1 === thesisOnly,
  }))

describe("how far along its road a project is", () => {
  it("has a part for every phase before one opens", () => {
    expect(progressOf(track, [])).toEqual({
      approved: 0,
      total: 7,
      parts: Array.from({ length: 7 }, () => "waiting"),
    })
  })

  it("is full where a phase is approved and lit where people work", () => {
    expect(progressOf(track, opened(["approved", "in_review"]))).toEqual({
      approved: 1,
      total: 7,
      parts: ["done", "open", ...Array.from({ length: 5 }, () => "waiting")],
    })
  })

  it.each<ShownPhaseState>(["open", "sent_back", "open_for_change"])(
    "%s is work and not done",
    (state) => {
      expect(progressOf(track, opened([state])).parts[0]).toBe("open")
    }
  )

  it("leaves out what a thesis-only pass skips, but not the last phase", () => {
    const passed = opened(["approved", "approved_thesis_only"], 2)

    expect(phasesOnRoad(track, passed).map(({ number }) => number)).toEqual([
      1, 2, 7,
    ])
    expect(progressOf(track, passed)).toEqual({
      approved: 2,
      total: 3,
      parts: ["done", "done", "waiting"],
    })
  })
})

describe("the phase that opens next", () => {
  const next = (states: ShownPhaseState[], thesisOnly?: number) => {
    const found = opensNext(track, opened(states, thesisOnly))

    return found && [found.phase.number, found.after?.number]
  }

  it("is the first of all before the set-up is done, after no other", () => {
    expect(next([])).toEqual([1, undefined])
  })

  it("waits for the phase before it on the road", () => {
    expect(next(["approved", "open"])).toEqual([3, 2])
    expect(next(["approved", "approved_thesis_only"], 2)).toEqual([7, 2])
  })

  it("is none once every phase has opened", () => {
    expect(next(Array.from({ length: 7 }, () => "approved"))).toBeUndefined()
  })
})
