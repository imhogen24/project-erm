import { expect, it } from "vitest"

import { chaptersOf, draftedChapter } from "./thesis"

// The table of chapters in the documentation of the helper.
it.each([
  ["02G", 2, 9],
  ["03H", 1, 8],
  ["04H", 1, 9],
] as const)("in %s chapters %i to %i have a draft", (workbook, from, to) => {
  expect(
    chaptersOf(workbook).flatMap(({ toolId }, index) =>
      draftedChapter(toolId) ? [index + 1] : []
    )
  ).toEqual(Array.from({ length: to - from + 1 }, (_, index) => from + index))
})
