import type { JsonObject } from "@imhogen/engine/db/schema"

import { tableOf } from "@/lib/gate"
import type { MinutesForm } from "@/lib/minutes/form"
import { nameOfIssue } from "@/lib/minutes/issues"
import { textIn, typedRows } from "@/lib/minutes/rows"
import { withoutSignOffs } from "@/lib/minutes/sign-off"

import { itemTables } from "./minutes-values"

// What is sent to the AI about a draft, as pure text. Only what is named here goes out:
// never the attendance, the recording link, a guest, an email address, or the name of the
// project or its workspace.

// The cells that hold an ID of the app, and are sent by name.
const people = new Set(["member", "owner", "assignee"])

export type Material = {
  text: string
  // Each text people wrote in it. A quote has to be in one of them.
  written: string[]
  // Whose key is whose.
  personByKey: ReadonlyMap<string, string>
}

type Asked = {
  form: MinutesForm
  // What the form holds (valuesOf).
  values: JsonObject
  // Who may be given a task, in the order of the panel's lists.
  members: readonly { id: string; name: string; role: string }[]
  // Everyone a cell of the values names, whether or not they are still on the project.
  names: ReadonlyMap<string, string>
  linkNames: Readonly<Record<string, string>>
  transcript: string
}

type Column = { key: string; label: string; type: string }

// Undefined while nothing is written in the form's own part or the three tables, and there
// is no transcript.
export function materialOf({
  form,
  values,
  members,
  names,
  linkNames,
  transcript,
}: Asked): Material | undefined {
  const said = withoutSignOffs(values)
  const written: string[] = []

  function cellText(
    { key, type }: Column,
    value: JsonObject[string] | undefined
  ) {
    const text = String(value ?? "").trim()

    if (text === "") {
      return ""
    }

    if (people.has(key)) {
      return names.get(text) ?? ""
    }

    if (key === "link") {
      return linkNames[text] ?? ""
    }

    if (key === "issue") {
      return nameOfIssue(text) ?? ""
    }

    // A number or a pick from a list is no words anybody wrote.
    if (type === "text" || type === "longText") {
      written.push(text)
    }

    return text
  }

  // The label on a line of its own, so a line of what was typed stays a line.
  const cell = (column: Column, value: JsonObject[string] | undefined) => {
    const text = cellText(column, value)

    return text === "" ? [] : [`[${column.label}]`, text]
  }

  const shared: string[] = itemTables.map(({ table }) => table)

  const sections = form.definition.fields.flatMap((field) => {
    const isSent = form.own.includes(field.key) || shared.includes(field.key)

    if (!isSent || field.hidden || field.systemFilled) {
      return []
    }

    if (field.type !== "table") {
      const lines = cell(field, said[field.key])

      return lines.length === 0 ? [] : [lines.join("\n")]
    }

    const rows = typedRows(said, field.key).map(({ row }) =>
      [
        `### ${textIn(row, "id")}`,
        ...field.columns
          .filter(({ numbered }) => !numbered)
          .flatMap((column) => cell(column, row[column.key])),
      ].join("\n")
    )

    return rows.length === 0 ? [] : [[`## ${field.label}`, ...rows].join("\n")]
  })

  // Picks alone, such as the students of a huddle, are nothing anybody wrote.
  if (written.length === 0 && transcript.trim() === "") {
    return undefined
  }

  const keyed = members.map((member, index) => ({
    ...member,
    key: `P${index + 1}`,
  }))

  const parts = [
    [
      "meeting",
      `Kind: ${form.name}\nDate: ${textIn(values, "date") || "Not given"}`,
    ],
    [
      "people",
      keyed.map(({ key, name, role }) => `${key}: ${name}, ${role}`).join("\n"),
    ],
    ["minutes", sections.join("\n\n")],
    ...(transcript.trim() === "" ? [] : [["transcript", transcript]]),
  ]

  return {
    text: parts
      .map(([name, text]) => `<${name}>\n${text}\n</${name}>`)
      .join("\n\n"),
    written: [...written, transcript],
    personByKey: new Map(keyed.map(({ key, id }) => [key, id])),
  }
}

// The people a set of minutes names in its cells.
export const namedIn = (form: MinutesForm, values: JsonObject): string[] =>
  form.definition.fields.flatMap((field) =>
    field.type === "table"
      ? field.columns
          .filter(({ key }) => people.has(key))
          .flatMap(({ key }) =>
            tableOf(values, field.key).map((row) => textIn(row, key))
          )
          .filter((id) => id !== "")
      : []
  )
