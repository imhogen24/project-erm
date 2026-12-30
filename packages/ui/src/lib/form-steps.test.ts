import { describe, expect, it } from "vitest"

import {
  MOST_STEPS,
  noSteps,
  redone,
  TYPING_PAUSE,
  undone,
  withChange,
  withEveryStep,
  type FormSteps,
} from "./form-steps"

const box = {}

const none: FormSteps<string> = noSteps

const typed = (
  steps: FormSteps<string>,
  held: string,
  at: number,
  where: typeof box = box
) => withChange(steps, { held, field: "aim", box: where, at })

const picked = (steps: FormSteps<string>, held: string, at = 0) =>
  withChange(steps, { held, field: "type", at })

const heldIn = (steps: FormSteps<string>) => steps.past.map(({ held }) => held)

describe("what one step is", () => {
  it("typing on in one box is one, from what was there before", () => {
    const steps = typed(typed(typed(none, "", 0), "2", 400), "25", 1400)

    expect(heldIn(steps)).toEqual([""])
  })

  it("a pause of more than a second starts another, counted from the last key", () => {
    const steps = typed(typed(none, "", 0), "2", TYPING_PAUSE)

    expect(heldIn(steps)).toEqual([""])
    expect(heldIn(typed(steps, "25", 2 * TYPING_PAUSE + 1))).toEqual(["", "25"])
  })

  it("another box is another step, and so is coming back to the first", () => {
    const steps = typed(typed(typed(none, "a", 0), "b", 1, {}), "c", 2)

    expect(heldIn(steps)).toEqual(["a", "b", "c"])
  })

  it("a pick, a tick and a row are one each, also right after another", () => {
    expect(heldIn(picked(picked(none, "a"), "b"))).toEqual(["a", "b"])
    expect(heldIn(typed(picked(typed(none, "a", 0), "b"), "c", 1))).toEqual([
      "a",
      "b",
      "c",
    ])
  })

  it("only the last hundred are kept", () => {
    const steps = Array.from({ length: MOST_STEPS + 5 }).reduce(
      (all: FormSteps<string>, _, index) => picked(all, String(index)),
      none
    )

    expect(MOST_STEPS).toBe(100)
    expect(steps.past).toHaveLength(100)
    expect(steps.past[0]!.held).toBe("5")
  })
})

describe("going back and forth", () => {
  it("gives back what was held, one step at a time, and again", () => {
    const steps = picked(picked(none, "one"), "two")
    const back = undone(steps, "three")!

    expect(back.to).toEqual({ held: "two", field: "type" })

    const further = undone(back.steps, "two")!

    expect(further.to.held).toBe("one")
    expect(undone(further.steps, "one")).toBeUndefined()

    const again = redone(further.steps, "one")!

    expect(again.to.held).toBe("two")
    expect(redone(again.steps, "two")!.to.held).toBe("three")
    expect(redone(steps, "three")).toBeUndefined()
  })

  it("a new change empties what could be done again", () => {
    const back = undone(picked(none, "one"), "two")!

    expect(picked(back.steps, "one").future).toEqual([])
  })

  it("typing after an undo is a step of its own", () => {
    const back = undone(typed(typed(none, "", 0), "2", 1), "25")!

    expect(heldIn(typed(back.steps, "", 2))).toEqual([""])
  })
})

it("a save's IDs reach every kept step, also those that were undone", () => {
  const back = undone(picked(picked(none, "new:1"), "b new:1"), "c new:1")!

  const steps = withEveryStep(back.steps, (held) =>
    held.replace("new:1", "OBS-06")
  )

  expect(heldIn(steps)).toEqual(["OBS-06"])
  expect(steps.future[0]!.held).toBe("c OBS-06")
})
