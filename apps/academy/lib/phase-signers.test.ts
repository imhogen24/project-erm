import { describe, expect, it } from "vitest"

import { workbooks } from "@/db/workbook-list"

import { phaseSigners, signerTitle } from "./phase-signers"

const said = (workbook: keyof typeof phaseSigners) =>
  phaseSigners[workbook].map((roles) => roles.join(" or ")).join(", ")

describe("who signs a phase", () => {
  it.each([
    [
      "PL, DE, AN",
      [
        "02A",
        "02B",
        "02D",
        "03A",
        "03B",
        "03C",
        "03D",
        "03H",
        "04A",
        "04C",
        "04D",
        "04E",
      ],
    ],
    ["DE, AN, CA", ["02C"]],
    ["PL, DE, CA", ["02E"]],
    ["PL, CA, TE", ["02F"]],
    ["PL, DE or TE, CA", ["02G"]],
    ["PL, AN, CA", ["03E", "03F"]],
    ["PL, DE, TE", ["03G", "04G"]],
    ["DE, AN, TE", ["04B", "04F"]],
    ["PL, DE, TE or AN", ["04H"]],
  ] as const)("%s sign %j", (roles, listed) => {
    for (const workbook of listed) {
      expect(said(workbook)).toBe(roles)
    }
  })

  it("is said for each of the 23 phases, and not for the charter", () => {
    expect(Object.keys(phaseSigners)).toEqual(
      workbooks.filter((workbook) => workbook !== "01")
    )
    expect(Object.keys(phaseSigners)).toHaveLength(23)
  })

  it("names every role that may sign a row", () => {
    expect(signerTitle(["DE", "TE"])).toBe(
      "DE Design Lead or TE Prototype & Test Engineer"
    )
  })
})
