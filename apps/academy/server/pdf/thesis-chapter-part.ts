import { fileIdOf } from "@imhogen/engine/fields/file-reference"
import type { DrawingValue } from "@imhogen/engine/fields/drawing-value"
import type { Block, Part } from "@imhogen/engine/pdf/document-pdf"
import { widestTable, type Section } from "@imhogen/engine/pdf/record-document"
import { headingOf } from "@imhogen/ui/lib/headings"

import { NOT_RUN, testTitle } from "@/lib/failed-tests"
import { phaseTitle } from "@/lib/project-routes"
import { standards } from "@/lib/standards"
import {
  isMarked,
  numberedName,
  type Limitations,
  type PlacedChapter,
} from "@/lib/thesis"
import { captionsOf } from "@/lib/thesis-captions"
import { shownToolId } from "@/lib/tool-id"
import type { ResolvedPart, ThesisChapter } from "@/server/thesis/read-thesis"

import { WIDE } from "./screen-pdf"

// A chapter of the thesis as a part of its PDF.

const NOT_WRITTEN = "Not written yet."

export const NOT_APPROVED = "This part is no longer approved work."

const NONE = "-"

export const pictureOf = ({ image }: DrawingValue) => ({
  kind: "drawing" as const,
  title: "",
  image: fileIdOf(image),
})

// Where a part or a file comes from, such as "P1.6, approved version 1".
export const sourceOf = ({
  toolId,
  version,
}: {
  toolId: string
  version: number
}) => `${shownToolId(toolId)}, approved version ${version}`

export const isDrawn = ({ kind }: Section) =>
  kind === "drawing" || kind === "diagram"

function partBlock(part: ResolvedPart): Block {
  if (part.isRemoved) {
    return { kind: "text", text: NOT_APPROVED }
  }

  // Its caption has the title already.
  const sections = part.sections.map((section) =>
    part.sections.length === 1 ||
    part.title.startsWith(headingOf(section.title))
      ? { ...section, title: "" }
      : section
  )

  const caption = `${part.title} (${sourceOf(part)})`

  return sections.every(isDrawn)
    ? { kind: "figure", caption, sections }
    : {
        kind: "table",
        caption,
        sections,
        landscape: widestTable(sections) >= WIDE,
      }
}

type Written = ThesisChapter["sections"][number]

const isBlank = ({ heading, text, approved, picture, caption }: Written) =>
  heading === "" &&
  text === "" &&
  approved.length === 0 &&
  !picture &&
  caption === ""

// The sections somebody wrote something in.
export const writtenIn = ({ sections }: Pick<ThesisChapter, "sections">) =>
  sections.filter((section) => !isBlank(section))

const sectionBlocks = (
  { heading, text, approved, picture, caption }: Written,
  number: string | undefined
): Block[] => {
  const title = [number, heading].filter(Boolean).join(" ")

  return [
    ...(title === "" ? [] : [{ kind: "heading" as const, text: title }]),
    { kind: "text", text },
    ...approved.map(partBlock),
    ...(picture
      ? [{ kind: "figure" as const, caption, sections: [pictureOf(picture)] }]
      : []),
  ]
}

function limitationBlocks({ tests, results, skipped }: Limitations): Block[] {
  const failed = tests.flatMap(({ phase, tests: ofPhase }) =>
    ofPhase.map((test) => [
      phaseTitle(phase),
      testTitle(test),
      test.needed,
      test.found ?? NOT_RUN,
      test.why ?? NONE,
      test.next ?? NONE,
    ])
  )

  const others = [
    ...results.map(({ phase, result, reason }) => [
      phaseTitle(phase),
      result,
      reason,
    ]),
    ...skipped.map((phase) => [phaseTitle(phase), "Skipped", NONE]),
  ]

  const table = (columns: string[], rows: string[][]): Block[] =>
    rows.length === 0
      ? []
      : [
          {
            kind: "table",
            sections: [{ kind: "table", title: "", columns, rows }],
          },
        ]

  return [
    { kind: "heading", text: "Limitations and future work" },
    ...table(
      ["Phase", "Test", "Needed", "Found", "Why", "What should be done next"],
      failed
    ),
    ...table(["Phase", "Result", "Why"], others),
  ]
}

function referenceBlocks({ references }: ThesisChapter): Block[] {
  const items = [
    ...references.standards.flatMap((key) => {
      const entry = standards.find((each) => each.key === key)

      return entry ? [[entry.code, entry.name].filter(Boolean).join(": ")] : []
    }),
    ...references.sources,
  ]

  return items.length === 0
    ? []
    : [
        { kind: "heading", text: "References" },
        { kind: "numbered", items },
      ]
}

// With the number each caption gets in the chapter.
function numbered(chapter: PlacedChapter, blocks: Block[]): Block[] {
  const captioned = blocks.flatMap((block) =>
    (block.kind === "table" || block.kind === "figure") &&
    block.caption !== undefined
      ? [{ block, kind: block.kind, words: block.caption }]
      : []
  )

  const captions = captionsOf(chapter, captioned)

  return blocks.map((block) => {
    const at = captioned.findIndex((each) => each.block === block)

    return at === -1 ? block : { ...block, caption: captions[at] }
  })
}

// "2 Concept Synthesis & Selection", or "Appendix" with its name.
const headingOfChapter = (chapter: PlacedChapter) =>
  chapter.kind === "appendix" && !/^append/i.test(chapter.name)
    ? `Appendix: ${chapter.name}`
    : numberedName(chapter)

export function partOfChapter(
  chapter: ThesisChapter,
  limitations: Limitations | undefined
): Part {
  const { number, recordId, toolId } = chapter

  return {
    heading: headingOfChapter(chapter),
    blocks: numbered(chapter, [
      ...(recordId === undefined
        ? [{ kind: "text" as const, text: NOT_WRITTEN }]
        : writtenIn(chapter).flatMap((section, index) =>
            sectionBlocks(
              section,
              number === undefined ? undefined : `${number}.${index + 1}`
            )
          )),
      ...(limitations && isMarked(toolId, "L")
        ? limitationBlocks(limitations)
        : []),
      ...referenceBlocks(chapter),
    ]),
  }
}
