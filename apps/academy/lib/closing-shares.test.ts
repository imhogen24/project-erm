import { describe, expect, it } from "vitest"

import { feeOf, pesewasText } from "./closing-payment"
import {
  dividedBetween,
  nobodysText,
  sharesOf,
  sharesPaidText,
  splitText,
} from "./closing-shares"

const team = (size: number) =>
  Array.from({ length: size }, (_, place) => `S${place + 1}`)

const paid = (...ids: string[]) => new Map(ids.map((id) => [id, 5_000]))

describe("the shares", () => {
  it.each([
    ["200 between 4", 20_000, team(4), paid(), [50, 50, 50, 50], 0],
    ["320 between 4", 32_000, team(4), paid(), [80, 80, 80, 80], 0],
    [
      "200 between 3, the odd pesewas to the first",
      20_000,
      team(3),
      paid(),
      [66.67, 66.67, 66.66],
      0,
    ],
    ["one of 4 paid", 20_000, team(4), paid("S1"), [0, 50, 50, 50], 0],
    [
      "a fifth joins after one paid",
      20_000,
      team(5),
      paid("S1"),
      [0, 37.5, 37.5, 37.5, 37.5],
      0,
    ],
    [
      "one who has not paid leaves after two paid",
      20_000,
      team(3),
      paid("S1", "S2"),
      [0, 0, 100],
      0,
    ],
    [
      "the last who has not paid leaves",
      20_000,
      team(3),
      paid("S1", "S2", "S3"),
      [0, 0, 0],
      50,
    ],
    [
      "one who paid leaves, and their money stays",
      20_000,
      ["S2", "S3", "S4"],
      paid("S1"),
      [50, 50, 50],
      0,
    ],
  ])("%s", (_name, amount, students, counted, shares, nobodys) => {
    const split = sharesOf({ amount, team: students, counted })

    expect(split.rows.map(({ share }) => share / 100)).toEqual(shares)
    expect(split.rows.map(({ personId }) => personId)).toEqual(students)
    expect(split.nobodys / 100).toBe(nobodys)
  })

  it("add up to the amount, whatever it is", () => {
    for (const amount of [1, 19_999, 20_000, 32_000]) {
      for (const people of [1, 2, 3, 6, 7]) {
        const shares = dividedBetween(amount, people)

        expect(shares.reduce((sum, each) => sum + each, 0)).toBe(amount)
        expect(shares).toEqual(shares.toSorted((one, other) => other - one))
      }
    }
  })

  it("read as people know them", () => {
    expect(splitText(4, feeOf("project"))).toBe("4 students, GHS 50 each")
    expect(splitText(2, feeOf("research_with_design"))).toBe(
      "2 students, GHS 160 each"
    )
    expect(splitText(3, feeOf("project"))).toBe(
      "3 students, GHS 66.67 or GHS 66.66 each"
    )
    expect(sharesPaidText(2, 4)).toBe("2 of 4 shares paid")
    expect(nobodysText(5_000)).toBe(
      "Left to pay GHS 50. Any student can pay it."
    )
    expect(pesewasText(feeOf("research_with_design"))).toBe("GHS 320")
  })
})
