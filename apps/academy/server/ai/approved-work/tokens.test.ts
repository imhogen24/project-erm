import { describe, expect, it } from "vitest"

import { isBackedBy, isId, tokensOf } from "./tokens"

const numbersIn = (text: string) => [...tokensOf(text).numbers]

const idsOf = (text: string) => [...tokensOf(text).ids]

describe("the numbers of a text", () => {
  it.each([
    ["1,150 kg/hr", ["1150"]],
    ["94.2%, at least 92 %", ["94.2", "92"]],
    ["94.20", ["94.2"]],
    ["from 10-20 mm", ["10", "20"]],
    ["cooled to -5 °C", ["-5"]],
    ["cooled to −5 °C", ["-5"]],
    ["cooled to –5 °C", ["-5"]],
    ["–.5 mm (–2 to >–3)", ["-0.5", "-2", "-3"]],
    ["220–240 V", ["220", "240"]],
    ["10 – 20 mm", ["10", "20"]],
    ["220 –240 V", ["220", "240"]],
    ["at 20\n–5 °C", ["20", "-5"]],
    ["a gap of .5 mm", ["0.5"]],
    ["Ø120 shaft", ["120"]],
    ["a grid of 5x5", ["5"]],
    ["150kg", ["150"]],
    ["½ of it", ["½"]],
    ["the drum", []],
  ])("of %j are %j", (text, found) => {
    expect(numbersIn(text)).toEqual(found)
  })

  it("are none of an ID's digits", () => {
    expect(numbersIn("TST-01 of P6.3 on S355 and CO₂")).toEqual([])
  })
})

describe("the IDs of a text", () => {
  it.each([
    ["This meets DS-099.", ["DS-099"]],
    ["ds-022: Peeling", ["DS-022"]],
    ["the DS-022-based test", ["DS-022"]],
    ["ECO-P6-01 on P6.3", ["ECO-P6-01", "P6.3"]],
    ["3 m³/h and 3 m3/h", ["M3"]],
    ["E-Stop at 20-Hr", []],
  ])("of %j are %j", (text, found) => {
    expect(idsOf(text)).toEqual(found)
  })

  it("stand alone or not", () => {
    expect(isId("TST-01")).toBe(true)
    expect(isId("TST-01 and TST-02")).toBe(false)
    expect(isId("Primary user")).toBe(false)
  })
})

describe("whether a text is backed", () => {
  it.each([
    ["2 drops", "12 drops", false],
    ["2 drops", "2.5 drops", false],
    ["2 drops", "2 drops", true],
    ["1150 kg", "1,150 kg", true],
    ["94%", "94.2%", false],
    ["5 °C", "-5 °C", false],
    ["–5 °C", "5 °C", false],
    ["–5 °C", "−5 °C", true],
    ["DS-02", "DS-022", false],
    ["The drum turned.", "", true],
  ])("%j by %j: %s", (text, source, isBacked) => {
    expect(isBackedBy(text, [tokensOf(source)])).toBe(isBacked)
  })

  it("by several together", () => {
    expect(isBackedBy("3 and 4", [tokensOf("3"), tokensOf("4")])).toBe(true)
  })
})
