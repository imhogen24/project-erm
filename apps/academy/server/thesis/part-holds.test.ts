import type { JsonObject } from "@imhogen/engine/db/schema"
import {
  defineTool,
  type ToolDefinition,
} from "@imhogen/engine/tools/define-tool"
import { registerTool } from "@imhogen/engine/tools/registry"
import { describe, expect, it } from "vitest"

import { routes } from "@/lib/project-routes"
import type { Limitations } from "@/lib/thesis"

import { contentOf } from "./chapter-content"
import { holdsOf } from "./part-holds"

const file = (last: number) => `file:00000000-0000-4000-8000-00000000000${last}`

type Options = {
  photo?: string
  title?: string
  yes?: string
  fixed?: string
  words?: string
}

const screen = ({
  photo = "Photo",
  title = "Welds",
  yes = "Passed",
  fixed = "Frame",
}: Options = {}): ToolDefinition =>
  defineTool({
    id: "X5",
    name: "Welds",
    workbook: "02E",
    tier: "both",
    fields: [
      { key: "photo", label: photo, type: "fileLink" },
      { key: "isDone", label: yes, type: "boolean" },
      { key: "cost", label: "Cost", type: "currency" },
      {
        key: "welds",
        label: title,
        type: "table",
        fixedRows: [{ part: fixed }],
        columns: [
          { key: "part", label: "Part", type: "text" },
          { key: "length", label: `${title} (mm)`, type: "number" },
          {
            key: "needs",
            label: "Needs",
            type: "select",
            multiple: true,
            options: [],
            optionsFrom: [
              { tool: "X4", field: "needs", column: "id", describedBy: "text" },
            ],
          },
        ],
      },
    ],
  })

// As the server fills in the words of another screen.
const withWords = (options: Options = {}): Pick<ToolDefinition, "fields"> => ({
  fields: screen(options).fields.map((field) =>
    field.type === "table"
      ? {
          ...field,
          columns: field.columns.map((column) =>
            column.type === "select"
              ? {
                  ...column,
                  options: [
                    `LP-001: ${options.words ?? "The frame holds 40 kg"}`,
                  ],
                }
              : column
          ),
        }
      : field
  ),
})

registerTool(screen())

const ANSWERS: JsonObject = {
  photo: file(1),
  isDone: true,
  cost: 1200,
  welds: [{ part: "Frame", length: 40, needs: "LP-001" }],
}

const KEYS = ["photo", "isDone", "cost", "welds"]

const chapterWith = (
  options: Options = {},
  answers: JsonObject = ANSWERS,
  limitations?: Limitations
) =>
  contentOf(
    {
      toolId: "02G-CH-09",
      answers: { sections: [{ text: "It works." }] },
      files: [],
      sections: [
        {
          heading: "Results",
          text: "It works.",
          caption: "",
          picks: ["X5:photo"],
          approved: [
            {
              code: "X5:photo",
              name: "Welds",
              toolId: "X5",
              title: options.title ?? "Welds",
              // As drawn, with the label in it.
              sections: [
                {
                  kind: "rows",
                  title: "Details",
                  rows: [
                    { label: options.photo ?? "Photo", value: "weld.jpg" },
                  ],
                },
              ],
              holds: holdsOf(withWords(options), answers, KEYS),
              isRemoved: false,
              phase: routes["AC-PD"].phases[4]!,
              version: 1,
              isKept: false,
            },
          ],
        },
      ],
    },
    limitations
  )!

describe("what a chapter says", () => {
  it("is the same under other labels, titles and fixed words", () => {
    expect(
      chapterWith({
        photo: "Photo of the weld",
        title: "Weld seams",
        yes: "Accepted",
        fixed: "Main frame",
      })
    ).toEqual(chapterWith())
  })

  it("is the same for a number stored as text and an empty row at the end", () => {
    expect(
      chapterWith(
        {},
        {
          ...ANSWERS,
          cost: "1200",
          welds: [{ length: "40", needs: "LP-001" }, { length: "" }],
        }
      )
    ).toEqual(chapterWith())
  })

  it.each<[string, Options, JsonObject]>([
    ["another answer", {}, { cost: 1300 }],
    ["another file, whatever its name", {}, { photo: file(2) }],
    ["other words behind a pick", { words: "The frame holds 60 kg" }, {}],
  ])("differs with %s", (_, options, answers) => {
    const now = chapterWith(options, { ...ANSWERS, ...answers })

    expect(now.hash).not.toBe(chapterWith().hash)
    expect(now.sources).toMatchObject([{ code: "X5:photo", workbook: "02E" }])
  })

  it("holds a result by its key, not by its name", () => {
    const limited = (result: string, reason = "It costs too much.") =>
      contentOf(
        {
          toolId: "04H-CH-09",
          answers: { sections: [] },
          sections: [],
          files: [],
        },
        {
          tests: [],
          skipped: [],
          results: [
            {
              phase: routes["AC-RD"].phases[4]!,
              key: "not_feasible",
              result,
              reason,
            },
          ],
        }
      )!

    expect(limited("Not feasible")).toEqual(limited("Cannot be built"))
    expect(limited("Not feasible", "It is unsafe.").hash).not.toBe(
      limited("Not feasible").hash
    )
  })
})
