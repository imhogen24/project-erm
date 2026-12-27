import { describe, expect, it } from "vitest"

import { chapterProblems } from "@/lib/chapter-problems"
import type { Offered } from "@/lib/offered-work"

const offered: Offered = {
  parts: Array.from({ length: 12 }, (_, at) => `02B-P4.3:part${at}`),
  files: Array.from({ length: 22 }, (_, at) => `02F-P6.3:file${at}`),
  needsPart: true,
}

const [part] = offered.parts

const wrong = (
  section: Record<string, string>,
  given: Offered | undefined = offered
) =>
  chapterProblems(
    { sections: [{ heading: "Results", text: "It works.", ...section }] },
    given
  )

const inSection = (message: string) => [
  { field: "sections", row: 0, column: "approved", message },
]

describe("what is wrong with the picks of a chapter", () => {
  it("is nothing for approved parts, which count as the section's content", () => {
    expect(wrong({ approved: part! })).toEqual([])
    expect(wrong({ text: "", approved: part! })).toEqual([])
    expect(wrong({ approved: offered.parts.slice(0, 10).join(", ") })).toEqual(
      []
    )
  })

  it("is a section with no text, no pick and no picture", () => {
    expect(
      wrong({ text: "" }, { ...offered, needsPart: false }).map(
        ({ message }) => message
      )
    ).toEqual(["Write a text, pick approved work or add a picture."])
  })

  it("is a chapter with none, while its phases have approved parts", () => {
    expect(wrong({})).toEqual([
      {
        field: "sections",
        message: "Pick at least one part of the approved work.",
      },
    ])
    expect(wrong({}, { ...offered, needsPart: false })).toEqual([])
  })

  it("is a pick that is no longer there, and more than ten", () => {
    expect(wrong({ approved: `${part}, 02B-P4.3:gone` })).toEqual(
      inSection("This is no longer approved work. Remove it.")
    )
    expect(wrong({ approved: offered.parts.slice(0, 11).join(", ") })).toEqual(
      inSection("Pick at most 10 parts.")
    )
  })

  it("is a file that is no longer there, and more than twenty", () => {
    const attach = (attachments: string) =>
      chapterProblems(
        { sections: [], attachments },
        { ...offered, needsPart: false }
      )

    expect(attach(offered.files.slice(0, 20).join(", "))).toEqual([])
    expect(attach("02F-P6.3:gone")).toEqual([
      {
        field: "attachments",
        message: "This file is no longer in the approved work. Remove it.",
      },
    ])
    expect(attach(offered.files.slice(0, 21).join(", "))).toEqual([
      { field: "attachments", message: "Pick at most 20 files." },
    ])
  })

  it("is not said while nobody read what is approved", () => {
    expect(
      chapterProblems({
        sections: [{ heading: "A", text: "B", approved: "02B-P4.3:gone" }],
      })
    ).toEqual([])
  })
})
