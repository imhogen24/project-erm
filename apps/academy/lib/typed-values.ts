import type { JsonObject } from "@imhogen/engine/db/schema"
import type { FormValues } from "@imhogen/engine/fields/values"
import type { ToolDefinition } from "@imhogen/engine/tools/define-tool"

export type ScreenValues = JsonObject

// The stand-in of a row that was added and not saved yet (fields/kept-ids.ts).
const STAND_IN = /new:\d+/g

// What the form holds, with the IDs that saves since gave the rows added in it: in the
// rows, in the picks of them and in the grids that follow them.
export const givenIds = (
  held: FormValues,
  given: ReadonlyMap<string, string>
): JsonObject =>
  // SAFETY: what a form holds is what it sends, which is plain JSON.
  JSON.parse(
    JSON.stringify(held).replace(STAND_IN, (id) => given.get(id) ?? id)
  ) as JsonObject

// The answers as they are typed. What the form does not hold in full stays as the page read
// it: the values of an earlier phase, and the fields that never reach the page, such as the
// calculations of Mesh & Parity. An answer that was emptied stays empty.
export function typedValues(
  { fields }: Pick<ToolDefinition, "fields">,
  read: JsonObject,
  typed: JsonObject
): JsonObject {
  const onPage = new Map(fields.map((field) => [field.key, field]))

  const kept = Object.entries(read).filter(([key]) => {
    const field = onPage.get(key)

    return (
      !field ||
      field.hidden ||
      field.inherited ||
      (field.systemFilled && typed[key] === undefined)
    )
  })

  return { ...typed, ...Object.fromEntries(kept) }
}
