import { describe, expect, it } from "vitest"

import { workbooks } from "@/db/workbook-list"

import {
  openTracks,
  phaseTitle,
  routeName,
  routes,
  trackOf,
  type ProjectOutput,
} from "./project-routes"

const gates = (letter: string, numbers: number[]) =>
  numbers.map((number) => `${letter}G-${number}`)

const all = [1, 2, 3, 4, 5, 6, 7, 8]

describe("the route the answers pick", () => {
  it.each<[ProjectOutput, boolean | null, string, string, number[], string[]]>([
    [
      "machine",
      false,
      "AC-PD",
      "Product design",
      [1, 2, 3, 4, 5, 6, 7],
      gates("A", [1, 2, 3, 4, 5, 6, 7]),
    ],
    [
      "existing_process",
      false,
      "AC-PR-A",
      "Improving a process",
      [1, 2, 6, 7, 8],
      gates("P", [1, 2, 6, 7, 8]),
    ],
    [
      "new_line",
      false,
      "AC-PR-B",
      "New process line",
      [3, 4, 5, 6, 7, 8],
      gates("P", [3, 4, 5, 6, 7, 8]),
    ],
    ["research", null, "AC-RD", "Research", all, gates("R", all)],
    [
      "machine",
      true,
      "AC-RD",
      "Research, then Product design",
      all,
      gates("R", all),
    ],
    [
      "existing_process",
      true,
      "AC-RD",
      "Research, then Improving a process",
      all,
      gates("R", all),
    ],
    [
      "new_line",
      true,
      "AC-RD",
      "Research, then New process line",
      all,
      gates("R", all),
    ],
  ])(
    "%s, research first %s: %s",
    (output, researchFirst, track, name, numbers, expected) => {
      const answers = { output, researchFirst }

      expect(trackOf(answers)).toBe(track)
      expect(routeName(answers)).toBe(name)

      const { phases } = routes[trackOf(answers)]

      expect(phases.map(({ number }) => number)).toEqual(numbers)
      expect(phases.map(({ gate }) => gate)).toEqual(expected)
    }
  )

  it("names every phase with its number, and its own workbook", () => {
    expect(routes["AC-PD"].phases.map(phaseTitle)).toEqual([
      "P1 Brief and specifications",
      "P2 Concepts",
      "P3 Layout and calculations",
      "P4 Simulation",
      "P5 Parts list and drawings",
      "P6 Prototype and tests",
      "P7 Thesis and closing",
    ])

    const books = (track: keyof typeof routes) =>
      routes[track].phases.map(({ workbook }) => workbook)

    expect(books("AC-PD")[0]).toBe("02A")
    expect(books("AC-PR-A")).toEqual(["03A", "03B", "03F", "03G", "03H"])
    expect(books("AC-PR-B")[0]).toBe("03C")
    expect(books("AC-RD")[0]).toBe("04A")
    // Between them they use every workbook but the charter.
    expect(
      new Set(Object.values(routes).flatMap(({ track }) => books(track))).size
    ).toBe(workbooks.length - 1)
  })

  it("has research open, and not the new process line", () => {
    expect(openTracks).toContain("AC-PD")
    expect(openTracks).toContain("AC-RD")
    expect(openTracks).not.toContain("AC-PR-B")
  })
})
