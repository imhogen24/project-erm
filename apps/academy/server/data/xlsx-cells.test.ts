import { describe, expect, it } from "vitest"

import { answerCell, sheetNameOf, textCell, workedCell } from "./xlsx-cells"

const number = { type: "number", label: "Qty" }

const text = { type: "text", label: "Total" }

describe("what somebody typed", () => {
  it("is a number or a date only in a cell of one", () => {
    expect(answerCell("typed", number, "13.8")).toEqual({
      kind: "typed",
      value: 13.8,
    })
    expect(answerCell("typed", text, "0244")).toEqual({
      kind: "typed",
      value: "0244",
    })
    expect(answerCell("typed", text, "12")).toMatchObject({ value: "12" })
    expect(
      answerCell("typed", { type: "date", label: "Due" }, "2027-02-01")
    ).toMatchObject({ value: new Date("2027-02-01T00:00:00Z") })
    expect(
      answerCell("typed", { type: "date", label: "Due" }, "1850-02-01").value
    ).toBe("1850-02-01")
  })

  it("is an amount by its type or its header", () => {
    const amount = { value: 1234, format: '"GHS" #,##0.00' }

    expect(
      answerCell("typed", { type: "currency", label: "Cost" }, "1234")
    ).toMatchObject(amount)
    expect(
      answerCell("typed", { type: "number", label: "Unit Cost (GHS)" }, "1234")
    ).toMatchObject(amount)
  })

  it("keeps a number too long for Excel as it is", () => {
    expect(answerCell("typed", number, "12345678901234567").value).toBe(
      "12345678901234567"
    )
  })

  it("leaves an empty answer empty", () => {
    expect(answerCell("typed", number, "")).toEqual({ kind: "typed" })
  })
})

describe("what the app worked out", () => {
  it.each([
    ["57.6 kg", 57.6, '0.0" kg"'],
    ["18", 18, undefined],
    ["GHS 4,125", 4125, '"GHS" #,##0.00'],
    ["72.2%", 72.2, '0.0"%"'],
    ["+1.5", 1.5, "+0.0"],
    ["-1,350 kg/hr", -1350, '#,##0" kg/hr"'],
  ])("%s is a number", (shown, value, format) => {
    expect(workedCell(text, shown)).toEqual({
      kind: "worked",
      value,
      ...(format && { format }),
    })
  })

  it.each([
    "4 of 5",
    "WS-05",
    "48 min, WS-05",
    "0012",
    "-",
    "2 - Secondary",
    "1,23",
  ])("%s stays a text", (shown) => {
    expect(workedCell(text, shown).value).toBe(shown)
  })
})

it("cuts a long text to what a cell takes, and never through a sign", () => {
  const cut = String(textCell("typed", "a".repeat(40_000)).value)

  expect(cut).toHaveLength(32_767)
  expect(cut.endsWith("a… (cut, see the PDF)")).toBe(true)
  expect(
    String(textCell("typed", "😀".repeat(20_000)).value).isWellFormed()
  ).toBe(true)
  expect(textCell("typed", "a".repeat(32_767)).value).toHaveLength(32_767)
})

describe("the name of a sheet", () => {
  it("has no sign Excel refuses and at most 31 characters", () => {
    expect(sheetNameOf("Loads [kN]: a/b*c?\\d", [])).toBe("Loads kN a b c d")
    expect(sheetNameOf("a".repeat(40), [])).toHaveLength(31)
    expect(sheetNameOf("'Quoted'", [])).toBe("Quoted")
    expect(sheetNameOf("[]", [])).toBe("Table")
  })

  it("ends in a number when it is there already, whatever its case", () => {
    expect(sheetNameOf("Parts", ["parts"])).toBe("Parts (2)")
    expect(sheetNameOf("Parts", ["Parts", "Parts (2)"])).toBe("Parts (3)")

    const long = "Simulation changes in the parts list"
    const first = sheetNameOf(long, [])
    const second = sheetNameOf(long, [first])

    expect(second).toHaveLength(31)
    expect(second.endsWith(" (2)")).toBe(true)
  })
})
