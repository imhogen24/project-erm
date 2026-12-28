import { describe, expect, it } from "vitest"

import {
  changeRequestFor,
  layoutStateOf,
  type LayoutWork,
} from "./finished-machine"

const FINISHED = { sizeUsed: "Finished machine", zone: "ZN-02", count: 1 }

const PLANNED = { sizeUsed: "Planned size" }

const layout = (
  state?: string,
  row?: Record<string, string | number>,
  isChangeAsked = false
): LayoutWork => ({
  ...(state && { phase: { state, version: 2 } }),
  payload: {
    zones: [{ id: "ZN-02", name: "Peeling", equipArea: 32 }],
    finishedMachines: row ? [{ machine: "EQ-02", ...row }] : [],
  },
  isChangeAsked,
})

describe("the state in the layout", () => {
  it.each([
    ["No longer in the plan", true, layout("open")],
    ["No longer in the plan", true, layout("approved")],
    ["No longer in the plan", true, layout()],
    // It is still in the approved layout.
    ["Used in Version 2", true, layout("approved", FINISHED)],
    ["Waits for P6", false, layout()],
    ["In the open layout", false, layout("open", FINISHED)],
    ["In the open layout", false, layout("in_review", PLANNED)],
    ["Not placed yet", false, layout("open", {})],
    ["Not placed yet", false, layout("open", { sizeUsed: "Finished machine" })],
    ["Not placed yet", false, layout("in_review")],
    ["Used in Version 2", false, layout("approved", FINISHED)],
    ["Planned size kept", false, layout("approved", PLANNED)],
    ["Change requested", false, layout("approved", undefined, true)],
    ["Not in the layout", false, layout("approved")],
  ])("%s, gone: %s", (state, isGone, work) => {
    expect(layoutStateOf({ id: "EQ-02", isGone }, work)).toBe(state)
  })
})

const machine = (id: string, name = "Abrasive Drum Peeler (Food-Grade)") => ({
  id,
  name,
  project: { id, title: name, code: "IGA-2026-018" },
  size: { length: 820, width: 660, height: 910, dryMass: 57.6 },
  planned: { length: 1800, width: 1000, height: 1350, dryMass: 380 },
})

const TEXT =
  "EQ-02 Abrasive Drum Peeler (Food-Grade) is finished (IGA-2026-018). It measures 820 x 660 x 910 mm and weighs 57.6 kg."

describe("the change request", () => {
  const asked = (machines: Parameters<typeof changeRequestFor>[0]) =>
    changeRequestFor(machines, {
      project: "Flour",
      mostText: 2000,
      mostIds: 200,
    })

  it("names the machine, its size and what was planned", () => {
    expect(asked([machine("EQ-02")])).toEqual({
      title: "EQ-02 is finished: change P6 of Flour?",
      reason: `${TEXT} Planned: 1,800 x 1,000 x 1,350 mm.`,
      affectedIds: "EQ-02",
    })
  })

  it("leaves out what was not planned", () => {
    expect(asked([{ ...machine("EQ-02"), planned: undefined }]).reason).toBe(
      TEXT
    )
  })

  it("names several machines, a group of sentences for each", () => {
    const { title, reason, affectedIds } = asked([
      machine("EQ-02"),
      machine("EQ-05", "Press"),
    ])

    expect(title).toBe("EQ-02 and EQ-05 are finished: change P6 of Flour?")
    expect(affectedIds).toBe("EQ-02, EQ-05")
    expect(reason).toMatch(/1,350 mm\. EQ-05 Press is finished/)
  })

  it("always fits what a request takes", () => {
    const { reason, affectedIds } = asked(
      Array.from({ length: 60 }, (_, index) => machine(`EQ-${index + 10}`))
    )

    expect(reason.length).toBeLessThanOrEqual(2000)
    expect(reason).toMatch(/And \d+ more\.$/)
    expect(affectedIds.length).toBeLessThanOrEqual(200)
  })
})
