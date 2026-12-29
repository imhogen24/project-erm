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

  // Its ID is how a refused Submit finds it (`showFirstWrong`).
  const classOf = (html: string) =>
    /<p id="rows-error" class="([^"]*)">Add at least 3 rows\./.exec(html)?.[1]

  it("closes the last row when there is no Add row over it", () => {
    expect(classOf(draw({ errors, readOnly: true }))).toContain("border-t")
    expect(classOf(draw({ errors }))).not.toContain("border-t")
  })
})

describe("a table whose rows are cards", () => {
  const drawn = (layout: "table" | "blocks" | "cards") =>
    renderToStaticMarkup(
      <RecordAppProvider app={app}>
        <ToolForm
          tool={
            // SAFETY: every key left out may be left out of a definition.
            {
              ...tool,
              fields: [
                {
                  key: "rows",
                  label: "Rows",
                  type: "table",
                  layout,
                  columns: [
                    {
                      key: "kind",
                      label: "Kind",
                      type: "select",
                      options: ["Stress", "Speed"],
                    },
                    {
                      key: "torque",
                      label: "Torque",
                      type: "number",
                      usedWhen: { column: "kind", is: ["Stress"] },
                    },
                    {
                      key: "limit",
                      label: "Limit",
                      type: "number",
                      labelWhen: [
                        { column: "kind", is: { Speed: "At most (m/s)" } },
                      ],
                    },
                  ],
                },
              ],
            } as ToolDefinition
          }
          values={{ rows: [{ kind: "Speed" }] }}
          onSave={nothing}
          onSubmit={nothing}
        />
      </RecordAppProvider>
    )

  const rowOf = (html: string) => html.slice(html.lastIndexOf('role="row"'))

  const cards = drawn("cards")

  it("leaves out a cell the row does not use, and names one after its choice", () => {
    expect(cards).not.toContain('for="rows-0-torque"')
    expect(cards).toContain("At most (m/s)")
    expect(cards.match(/Torque/g)).toHaveLength(1)
  })

  it("keeps the card of a phone at every width", () => {
    const table = cards.slice(cards.indexOf('role="table"'))

    expect(table.slice(0, table.indexOf("Add row"))).not.toContain("@md:grid")
    expect(table.slice(0, table.indexOf("Add row"))).not.toContain(
      "@md:sr-only"
    )
  })

  // P5b.2 of the ERM has this layout, and looks like any table.
  it("is no other table, also none with the layout blocks", () => {
    expect(drawn("blocks")).toBe(drawn("table"))
    expect(drawn("table")).toContain("@md:sr-only")
    expect(rowOf(drawn("table"))).not.toBe(rowOf(cards))
  })
})

describe("several picks in a field of its own", () => {
  // SAFETY: every key left out may be left out of a definition.
  const form = {
    ...tool,
    fields: [
      {
        key: "files",
        label: "Files",
        type: "select",
        options: ["A drawing"],
        multiple: true,
      },
    ],
  } as ToolDefinition

  it("has its button only for someone who may change it", () => {
    expect(draw({ form })).toContain('id="files"')
    expect(draw({ form, readOnly: true })).not.toContain('id="files"')
  })
})
