import { describe, expect, it } from "vitest"

import { projectStep, setupParts } from "@/lib/next-step"
import { whyNotOpen } from "@/lib/phase-opens"
import type { ShownPhaseState } from "@/lib/phase-state"
import { routes } from "@/lib/project-routes"
import { opensNext, opensWhen, type OpenedState } from "@/lib/road-progress"

const track = "AC-PD"

const supervisor = "Dr. K. Mensah-Bonsu"

const { phases } = routes[track]

const DONE = { isDone: true }

const settingUp = setupParts("p", {
  form: DONE,
  team: { isDone: false },
  supervisor: { isDone: false },
  calendar: DONE,
  isReady: false,
})

const opened = (
  states: ShownPhaseState[],
  thesisOnly?: number
): OpenedState[] =>
  states.map((state, index) => ({
    workbook: phases[index]!.workbook,
    state,
    isThesisOnly: index + 1 === thesisOnly,
  }))

const why = (number: number, states: OpenedState[]) =>
  whyNotOpen({
    projectId: "p",
    track,
    workbook: phases[number - 1]!.workbook,
    parts: settingUp,
    opened: states,
    supervisor,
    teamKind: "independent",
  })

// What Overview says of the same project.
const onOverview = (states: OpenedState[]) =>
  projectStep({
    projectId: "p",
    isSettingUp: states.length === 0,
    track,
    parts: settingUp,
    opened: states,
    supervisor,
    teamKind: "independent",
  })

describe("why a phase is not open", () => {
  it("names the parts of the set-up before the first phase, first the one Overview names", () => {
    const { opens, steps } = why(1, [])

    expect(opens).toBe("Opens when the setup is done")
    expect(steps.map(({ title }) => title)).toEqual(["Team", "Supervisor"])
    expect(onOverview([])).toMatchObject(steps[0]!)
  })

  it.each<ShownPhaseState>(["open", "in_review", "sent_back"])(
    "names the phase before it and who must act while that one is %s, as Overview does",
    (state) => {
      const { opens, steps } = why(2, opened([state]))

      expect(opens).toBe("Opens when P1 is approved")
      expect(steps).toHaveLength(1)
      expect(onOverview(opened([state]))).toMatchObject({
        href: steps[0]!.href,
        says: steps[0]!.says,
        actor: steps[0]!.actor,
      })
    }
  )

  it("says it as the row of Overview does", () => {
    const states = opened(["open"])

    expect(why(2, states).opens).toBe(
      opensWhen(opensNext(track, states)?.after)
    )
  })

  it("names the phase before it also while that one is not open, and says so", () => {
    const { opens, steps } = why(5, opened(["approved", "open"]))

    expect(opens).toBe("Opens when P4 is approved")
    expect(steps).toEqual([
      expect.objectContaining({
        href: expect.stringContaining(phases[3]!.workbook),
        state: "not_open",
      }),
    ])
  })

  it("never names a skipped phase", () => {
    const states = opened(["approved", "approved_thesis_only"], 2)
    const { opens, steps } = why(phases.length, states)

    expect(opens).toBe("Opens when P2 is approved")
    expect(steps.map(({ href }) => href)).toEqual([
      expect.stringContaining(phases[1]!.workbook),
    ])
  })
})
