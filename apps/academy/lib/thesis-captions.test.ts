import { describe, expect, it } from "vitest"

import { captionsOf, type Captioned } from "./thesis-captions"

const items: Captioned[] = [
  { kind: "table", words: "Specification" },
  { kind: "figure", words: "Boundary" },
  { kind: "figure", words: "Test rig" },
  { kind: "table", words: "Matrix" },
  { kind: "figure", words: "" },
]

describe("the captions of a chapter", () => {
  it.each([
    [
      "a numbered chapter",
      { kind: "numbered", number: 1 },
      [
        "Table 1.1 Specification",
        "Figure 1.1 Boundary",
        "Figure 1.2 Test rig",
        "Table 1.2 Matrix",
        "Figure 1.3",
      ],
    ],
    [
      "the appendix",
      { kind: "appendix" },
      [
        "Table A.1 Specification",
        "Figure A.1 Boundary",
        "Figure A.2 Test rig",
        "Table A.2 Matrix",
        "Figure A.3",
      ],
    ],
    [
      "a front chapter",
      { kind: "front" },
      ["Specification", "Boundary", "Test rig", "Matrix", ""],
    ],
  ] as const)("in %s", (_name, chapter, captions) => {
    expect(captionsOf(chapter, items)).toEqual(captions)
  })
})
