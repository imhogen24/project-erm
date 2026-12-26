import { describe, expect, it } from "vitest"

import { phoneNumber } from "./phone-number"

describe("a phone number", () => {
  it.each([
    "+233 24 123 4567",
    "+233-24-123-4567",
    "00233 24 123 4567",
    "  +233 (0)24 123 4567 ",
    "+233241234567",
    "(+233) 24 123 4567",
    "(00233) 24 123 4567",
    "( +233 ) 24 123 4567",
    "\u202a+233 24 123 4567\u202c",
    "\u200e(+233) 24 123 4567",
  ])("written %s is stored as +233241234567", (typed) => {
    expect(phoneNumber(typed)).toBe("+233241234567")
  })

  it.each([
    ["+233 20 123 4567", "+233201234567"],
    ["+44 7400 123456", "+447400123456"],
  ])("written %s is stored as %s", (typed, stored) => {
    expect(phoneNumber(typed)).toBe(stored)
  })

  it.each([
    ["nothing", ""],
    ["no country code", "024 123 4567"],
    ["no country code, in brackets", "(024) 123 4567"],
    ["a country code with no plus", "233 24 123 4567"],
    ["too few digits", "+233 24 123"],
    ["a start Ghana gives to no number", "+233 22 123 4567"],
    ["one digit missing", "+233 24 123 456"],
    ["more digits than any number has", "+49 15123456789012"],
    ["too many digits", "+233 24 123 45678"],
    ["a country code nobody has", "+999 24 123 4567"],
    ["the example as it is shown", "+233 XX XXX XXXX"],
    ["two numbers", "+233 24 123 4567 / +233 20 123 4567"],
  ])("with %s is refused", (_name, typed) => {
    expect(phoneNumber(typed)).toBeUndefined()
  })
})
