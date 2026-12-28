import { expect, it } from "vitest"

import { closingFeeMessages } from "./closing-payment"
import { whyNotCovered } from "./paid-design"

const covered = {
  isDesignOfResearch: true,
  isPaid: true,
  isPlaceFree: true,
  isLastPhaseOpen: true,
  counted: 0,
}

it("covers a design when all of it is true", () => {
  expect(whyNotCovered(covered)).toBeUndefined()
})

it.each([
  [{ isDesignOfResearch: false }, closingFeeMessages.noPaidDesign],
  [{ isPaid: false }, closingFeeMessages.noPaidDesign],
  [{ isLastPhaseOpen: false }, closingFeeMessages.noPaidDesign],
  [
    { isPlaceFree: false },
    "The paid design is already used by another project.",
  ],
  [{ counted: 1 }, "Part of the fee is paid already, so this cannot change."],
])("does not with %o", (change, message) => {
  expect(whyNotCovered({ ...covered, ...change })).toBe(message)
})
