import type { ToolDefinition } from "@imhogen/engine/tools/define-tool"
import { renderToStaticMarkup } from "react-dom/server"
import { describe, expect, it } from "vitest"

import {
  RecordAppProvider,
  type RecordApp,
} from "@imhogen/ui/components/record-app"
import { ToolForm } from "@imhogen/ui/components/tool-form"

const nothing = () => undefined

const app: RecordApp = {
  hasLiveValues: () => false,
  liveValues: nothing,
  upload: () => Promise.reject(new Error("No uploads here")),
}

// SAFETY: every key left out may be left out of a definition.
const tool = {
  id: "A form",
  name: "A form",
  workbook: "none",
  tier: "both",
  fields: [
    { key: "title", label: "Title", type: "text", required: true },
    {
      key: "rows",
      label: "Rows",
      type: "table",
      leastRows: 3,
      columns: [
        { key: "text", label: "Text", type: "text", required: true },
        { key: "day", label: "Day", type: "date" },
      ],
    },
  ],
} as ToolDefinition

const values = { title: "One", rows: [{ text: "a" }, { text: "b" }] }

function draw({
  parts = {},
  form = tool,
  ...props
}: {
  form?: ToolDefinition
  parts?: Partial<RecordApp>
  idPrefix?: string
  readOnly?: boolean
  errors?: { field: string; message: string; row?: number; column?: string }[]
} = {}) {
  return renderToStaticMarkup(
    <RecordAppProvider app={{ ...app, ...parts }}>
      <ToolForm
        tool={form}
        values={values}
        onSave={nothing}
        onSubmit={nothing}
        {...props}
      />
    </RecordAppProvider>
  )
}

const all = (html: string, attribute: string) =>
  [...html.matchAll(new RegExp(`\\s${attribute}="([^"]*)"`, "g"))].map(
    ([, value]) => value!
  )

describe("the ids of a form", () => {
  const errors = [
    { field: "title", message: "Wrong" },
    { field: "rows", row: 0, column: "text", message: "Wrong" },
  ]

  it("are its fields' keys", () => {
    expect(all(draw(), "id")).toEqual(
      expect.arrayContaining(["title", "rows-0-text", "rows-1-day"])
    )
  })

  it("all have the prefix the caller gives, and so has what points at them", () => {
    const html = draw({ idPrefix: "panel-", errors })
    const ids = all(html, "id")

    expect(ids).toEqual(
      expect.arrayContaining([
        "panel-title",
        "panel-title-error",
        "panel-rows-0-text",
        "panel-rows-0-text-error",
      ])
    )

    const plain = new Set(all(draw({ errors }), "id"))

    expect(ids.filter((id) => plain.has(id))).toEqual([])

    for (const target of [
      ...all(html, "for"),
      ...all(html, "aria-describedby"),
    ]) {
      expect(ids).toContain(target)
    }
  })
})

describe("the parts an app draws itself", () => {
  it("take the place of the field and the cells it names", () => {
    const html = draw({
      parts: {
        control: ({ field, column, id }) =>
          field === "title" || column === "day" ? (
            <output id={id}>own</output>
          ) : undefined,
      },
    })

    expect(html.match(/>own</g)).toHaveLength(3)
  })

  it("say which rows stay", () => {
    const html = draw({
      parts: { mayRemoveRow: (_field, row) => row.text !== "a" },
    })

    expect(html).not.toContain('aria-label="Remove row 1"')
    expect(html).toContain('aria-label="Remove row 2"')
  })
})

describe("the title of a box with one long text", () => {
  const titleOf = (required: boolean, section?: string) =>
    /<section aria-label="([^"]*)"/.exec(
      draw({
        // SAFETY: every key left out may be left out of a definition.
        form: {
          ...tool,
          fields: [
            {
              key: "aim",
              label: "Research aim",
              type: "longText",
              required,
              ...(section && { section }),
            },
          ],
        } as ToolDefinition,
      })
    )?.[1]

  it("ends in the mark of a required field, and only of one", () => {
    expect(titleOf(true)).toBe("Research aim *")
    expect(titleOf(true, "Purpose")).toBe("Purpose *")
    expect(titleOf(false)).toBe("Research aim")
  })
})

describe("the message of a whole table", () => {
  const errors = [{ field: "rows", message: "Add at least 3 rows." }]

  const classOf = (html: string) =>
    /<p class="([^"]*)">Add at least 3 rows\./.exec(html)?.[1]

  it("closes the last row when there is no Add row over it", () => {
    expect(classOf(draw({ errors, readOnly: true }))).toContain("border-t")
    expect(classOf(draw({ errors }))).not.toContain("border-t")
  })
})
