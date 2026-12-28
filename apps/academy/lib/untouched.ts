import type { JsonObject } from "@imhogen/engine/db/schema"
import { isGridWritten, itemGridOf } from "@imhogen/engine/fields/item-grid"
import type { Field } from "@imhogen/engine/tools/define-tool"

import { tableOf } from "@/lib/gate"
import type { Around } from "@/lib/live-values"
import { isRowStarted } from "@/lib/started-rows"

const isAnswered = (field: Field, values: JsonObject): boolean => {
  if (field.systemFilled || field.inherited) {
    return false
  }

  const held = values[field.key]

  if (field.type === "table") {
    return (
      !field.readOnly &&
      tableOf(values, field.key).some((row, index) =>
        isRowStarted(field, row, index)
      )
    )
  }

  if (field.type === "itemGrid") {
    return isGridWritten(itemGridOf(held))
  }

  return held !== undefined && held !== null && held !== "" && held !== false
}

// Whether nobody has typed anything yet on a screen, nor on the others its sums read,
// so a summary of them opens with no red row, as every new screen does.
export const isUntouched = (
  toolId: string,
  values: JsonObject,
  fields: readonly Field[],
  { records }: Pick<Around, "records">
): boolean =>
  Object.entries(records).every(
    ([read, payload]) => read === toolId || payload === undefined
  ) && !fields.some((field) => isAnswered(field, values))
