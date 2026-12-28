import type { TableField } from "@imhogen/engine/tools/define-tool"

import { list, workedOut } from "../settled-tables"
import { shortResult, zonePick } from "./space-tables"

// The last table of P6.1 as data: the custom machines of the line whose own project is
// finished, one row each. Its rows are the list the server gives beside the screen
// (server/phases/given-lists.ts), and its rules are in lib/placed-machines.ts.

export const FINISHED_MACHINES = "finishedMachines"

export const FINISHED_SIZE = "Finished machine"

export const PLANNED_SIZE = "Planned size"

// Asked for only where the layout uses the size of the finished machine.
const ofFinished = { column: "sizeUsed", is: [FINISHED_SIZE] }

export const finishedMachinesTable: TableField = {
  key: FINISHED_MACHINES,
  label: "Finished custom machines",
  type: "table",
  required: false,
  rowsFrom: { given: true, field: FINISHED_MACHINES, keyedBy: "machine" },
  leftOutWhenEmpty: true,
  columns: [
    {
      key: "machine",
      label: "Machine",
      type: "text",
      systemFilled: true,
      isShort: true,
    },
    workedOut("name", "Name"),
    shortResult("size", "Length x Width x Height (mm)"),
    shortResult("dryMass", "Dry Mass (kg)"),
    list("sizeUsed", "Size used in the layout", [FINISHED_SIZE, PLANNED_SIZE]),
    { ...zonePick("zone", "Zone"), usedWhen: ofFinished },
    { key: "count", label: "How many", type: "number", usedWhen: ofFinished },
    shortResult("floorArea", "Floor Area (m²)"),
  ],
}
