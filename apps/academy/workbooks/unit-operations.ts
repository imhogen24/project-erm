import type { Column, TableField } from "@imhogen/engine/tools/define-tool"

import { keptId, NO, text, YES } from "./settled-tables"

// The unit operations of a new line as data: a table of P3.1 in 03C, which the screens
// of 03C and 03D follow. A workbook never imports another, so it is outside both.

export const CUSTOM = "Custom (AC-PD)"

const OEM = "OEM / COTS"

// The sheet's five units.
export const LEAST_UNITS = 5

const number = (key: string, label: string): Column => ({
  key,
  label,
  type: "number",
  required: true,
})

export const unitOperationsTable: TableField = {
  key: "unitOperations",
  label: "Unit operations block sequence & inter-stage buffering",
  type: "table",
  required: true,
  startsWithRow: LEAST_UNITS,
  leastRows: LEAST_UNITS,
  confirmRemove: true,
  movableRows: true,
  columns: [
    keptId("Unit ID", "UOP-", "lastUnit"),
    text("name", "Unit Operation Name"),
    text("function", "Primary Function"),
    number("temperature", "Op. Temp (°C)"),
    number("pressure", "Op. Press (bar)"),
    text("buffer", "Buffer / Surge Sizing"),
    {
      key: "sourcing",
      label: "Custom / OEM",
      type: "select",
      options: [OEM, CUSTOM],
      optionNames: {
        [OEM]: `Bought ready-made (${OEM})`,
        [CUSTOM]: "Custom machine (AC-PD)",
      },
      required: true,
    },
    {
      key: "tagged",
      label: "PFD Tagged?",
      type: "select",
      options: [YES, NO],
      startsAs: NO,
      required: true,
    },
  ],
}
