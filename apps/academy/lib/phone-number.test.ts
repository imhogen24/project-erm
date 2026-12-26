import { describe, expect, it } from "vitest"

import { phoneNumber } from "./phone-number"

describe("a phone number", () => {
  it.each([
    "+233 24 123 4567",
    "+233-24-123-4567",
    "00233 24 123 4567",
    "  +233 (0)24 123 4567 ",
    "+233241234567",
  ])("written %s is stored as +233241234567", (typed) => {
    expect(phoneNumber(typed)).toBe("+233241234567")
  })

  it.each([
    ["nothing", ""],
    ["no country code", "024 123 4567"],
    ["a country code with no plus", "233 24 123 4567"],
    ["too few digits", "+233 24 123"],
    ["too many digits", "+233 24 123 45678"],
    ["a country code nobody has", "+999 24 123 4567"],
    ["the example as it is shown", "+233 XX XXX XXXX"],
    ["two numbers", "+233 24 123 4567 / +233 20 123 4567"],
  ])("with %s is refused", (_name, typed) => {
    expect(phoneNumber(typed)).toBeUndefined()
  })
})
