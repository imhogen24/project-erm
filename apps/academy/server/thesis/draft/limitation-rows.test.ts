import { expect, it } from "vitest"

import { routes } from "@/lib/project-routes"
import { sourcesOf } from "@/server/ai/approved-work/paragraphs"

import { limitationRows } from "./limitation-rows"

const phases = routes["AC-RD"].phases

it("makes a row of every bad result and every skipped phase", () => {
  const rows = limitationRows(
    {
      tests: [],
      results: [
        {
          phase: phases[4]!,
          key: "not_feasible",
          result: "The idea is not feasible",
          reason: "The heater costs more than the budget.",
        },
      ],
      skipped: [phases[5]!, phases[6]!],
    },
    [],
    (text) => text.includes("budget")
  )

  expect(sourcesOf(rows)).toBe("P7 skipped; P6 skipped; P5 result")
  // The reason holds something that is never sent here.
  expect(rows[0]!.cells).toEqual([
    { label: "Phase", value: phases[4]!.name },
    { label: "Result", value: "The idea is not feasible" },
  ])
})
