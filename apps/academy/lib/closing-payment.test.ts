import { describe, expect, it } from "vitest"

import { closingFees } from "./closing-fee"
import {
  countArrival,
  feeOf,
  leftOf,
  paymentStateOf,
  pesewasText,
} from "./closing-payment"

const cedis = (amount: number) => amount * 100

describe("the fee", () => {
  it("is the price of one project, in pesewas", () => {
    expect(feeOf("project")).toBe(closingFees.project * 100)
    expect(feeOf("project")).toBe(20_000)
  })

  it("reads in cedis, with pesewas only when there are any", () => {
    expect(pesewasText(20_000)).toBe("GHS 200")
    expect(pesewasText(3_750)).toBe("GHS 37.50")
    expect(pesewasText(0)).toBe("GHS 0")
  })
})

describe("what counts", () => {
  it.each([
    ["less than what is left", 100, 50, 50, 0],
    ["more than what is left", 50, 100, 50, 50],
    ["for a settled payment", 0, 50, 0, 50],
    // Ended, closed early, or a plan that owes no fee now.
    ["where nothing may count", null, 200, 0, 200],
    ["exactly what is left", 200, 200, 200, 0],
  ])("%s", (_name, left, arrived, counted, tooMuch) => {
    expect(
      countArrival({
        left: left === null ? null : cedis(left),
        arrived: cedis(arrived),
      })
    ).toEqual({ counted: cedis(counted), tooMuch: cedis(tooMuch) })
  })
})

describe("the state", () => {
  it.each([
    [0, 20_000, "not_paid"],
    [1, 19_999, "part_paid"],
    [19_999, 1, "part_paid"],
    [20_000, 0, "paid"],
  ] as const)("with %i counted", (counted, left, state) => {
    expect(leftOf({ amount: 20_000, counted })).toBe(left)
    expect(paymentStateOf({ amount: 20_000, counted })).toBe(state)
  })
})
