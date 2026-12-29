import {
  defineTool,
  type ToolDefinition,
} from "@imhogen/engine/tools/define-tool"

import type { Workbook } from "@/db/workbook-list"
import {
  FILES_FIELD,
  MOST_FILES,
  MOST_PARTS,
  PARTS_COLUMN,
} from "@/lib/offered-work"
import type { SigningRole } from "@/lib/phase-signers"
import { standards } from "@/lib/standards"
import { toolIdOf } from "@/lib/tool-id"

// One chapter of the thesis. The lists are data, one for each last workbook
// (workbooks/02G/chapters.ts, 03H and 04H).
export type Chapter = {
  // As people see it, such as "CH-03".
  id: string
  name: string
  mustHold: string
  // The phases it is about. None when it is about the whole project.
  from: readonly Workbook[]
  // Who looks after it. For information only: any student may write.
  owners: readonly SigningRole[]
  // Only a numbered one gets a chapter number.
  kind: "front" | "numbered" | "appendix"
  // Whether AI can draft its sections from approved work. Not one that holds names,
  // sources or files.
  hasDraft?: true
  hasCover?: true
  // An optional picture right after the cover. On the title sheet of the PDF the two
  // stand side by side, each with its line under it.
  secondPicture?: { label: string; caption: string; coverCaption: string }
  // The parts it has beyond its text, as the list of chapters marks them. R is the
  // references, F the files to attach, and L the limitations, which its page shows
  // under it (components/thesis/limitations.tsx).
  marks?: readonly ("R" | "L" | "F")[]
}

// The screen of a chapter. Each has one record of its own, so two students write two
// chapters at once. What is wrong with its sections is in lib/chapter-problems.ts.
export const chapterTool = (
  workbook: Workbook,
  { id, name, hasCover, secondPicture, marks }: Chapter
): ToolDefinition =>
  defineTool({
    id: toolIdOf(workbook, id),
    name,
    workbook,
    tier: "both",
    fields: [
      ...(hasCover
        ? [
            {
              key: "cover",
              label: "Cover picture",
              type: "drawing" as const,
            },
          ]
        : []),
      ...(secondPicture
        ? [
            {
              key: "secondPicture",
              label: secondPicture.label,
              type: "drawing" as const,
            },
          ]
        : []),
      {
        key: "sections",
        label: "Sections",
        type: "table",
        layout: "stacked",
        rowName: { column: "heading", fallback: "Section" },
        startsWithRow: true,
        leastRows: 1,
        leastRowsMessage: "Add at least one section.",
        confirmRemove: true,
        movableRows: true,
        columns: [
          { key: "heading", label: "Heading", type: "text", required: true },
          { key: "text", label: "Text", type: "longText" },
          {
            key: PARTS_COLUMN,
            label: "From approved work",
            type: "select",
            options: [],
            optionsFromWork: "parts",
            multiple: true,
            showsNames: true,
            searchable: true,
            mostPicks: MOST_PARTS,
          },
          { key: "picture", label: "Picture", type: "drawing" },
          { key: "caption", label: "Caption", type: "text" },
        ],
      },
      ...(marks?.includes("R")
        ? [
            {
              key: "standards",
              label: "Standards and methods",
              type: "select" as const,
              section: "References",
              multiple: true,
              showsNames: true as const,
              options: standards.map(({ key }) => key),
              optionNames: Object.fromEntries(
                standards.map(({ key, code, name: named }) => [
                  key,
                  code ? `${code}: ${named}` : named,
                ])
              ),
            },
            {
              key: "sources",
              label: "Other sources",
              type: "table" as const,
              confirmRemove: true,
              columns: [
                {
                  key: "source",
                  label: "Source",
                  type: "text" as const,
                  required: true,
                },
              ],
            },
          ]
        : []),
      ...(marks?.includes("F")
        ? [
            {
              key: FILES_FIELD,
              label: "Files to attach",
              type: "select" as const,
              section: "Attachments",
              options: [],
              optionsFromWork: "files" as const,
              multiple: true,
              showsNames: true as const,
              searchable: true as const,
              mostPicks: MOST_FILES,
            },
          ]
        : []),
      {
        key: "pages",
        label: "Estimated pages",
        type: "number",
        section: "Length",
      },
    ],
  })
