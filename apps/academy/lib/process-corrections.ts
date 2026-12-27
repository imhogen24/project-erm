import type { JsonObject } from "@imhogen/engine/db/schema"
import { z } from "zod"

import { tableOf, type GateWork } from "@/lib/gate"
import { isFinished, type Pickable } from "@/lib/process-map"
import {
  CLOSED,
  correctionColumns,
  OPEN,
  pickedFrom,
} from "@/workbooks/03A/columns"

const text = z.string().trim().catch("")

// The rows a list of the corrections offers: those with an ID and a description. The
// engine leaves the same ones out (describedRows).
const offeredBy = (
  sources: (typeof pickedFrom)[keyof typeof pickedFrom],
  records: GateWork["records"]
): ReadonlySet<string> =>
  new Set(
    sources.flatMap(({ tool, field, column, describedBy }) =>
      tableOf(records[tool], field).flatMap((row) => {
        const id = text.parse(row[column])
        const described = text.parse(row[describedBy])

        return id === "" ||
          described === "" ||
          described.toUpperCase() === "N/A"
          ? []
          : [id]
      })
    )
  )

// The finished corrections of P1.4, and the IDs of those still open. One that picked a
// row which was removed is not finished, so the other screens are read too.
export function correctionCounts(
  payload: JsonObject | undefined,
  records: GateWork["records"]
) {
  const pickable: Pickable = {
    stakeholders: offeredBy(pickedFrom.stakeholders, records),
    mapElement: offeredBy(pickedFrom.mapElement, records),
  }

  const finished = tableOf(payload, "corrections").filter((row) =>
    isFinished(correctionColumns, row, pickable)
  )

  return {
    all: finished.length,
    closed: finished.filter(({ status }) => status === CLOSED).length,
    open: finished
      .filter(({ status }) => status === OPEN)
      .map(({ id }) => text.parse(id)),
  }
}
