import type { Column, TableField } from "@imhogen/engine/tools/define-tool"

import { DESIGN_BASIS, EQUIPMENT_SCHEDULE } from "@/lib/tool-id"

import { unitOperationsTable } from "../unit-operations"
import {
  BUY,
  CUSTOM,
  DATASHEETS,
  EQUIPMENT,
  LEAST_DATASHEETS,
  LEAST_MACHINES,
  MACHINE,
  materials,
} from "./equipment"

// The tables of P4.1 and P4.2, which the screens, their rules and the checks read.

const required = true as const

const text = (key: string, label: string): Column => ({
  key,
  label,
  type: "text",
  required,
})

const number = (key: string, label: string): Column => ({
  key,
  label,
  type: "number",
  required,
})

// Filled in as the row is typed (lib/equipment.ts).
const workedOut = (key: string, label: string): Column => ({
  key,
  label,
  type: "text",
  systemFilled: true,
  wraps: true,
})

export const scheduleTable: TableField = {
  key: EQUIPMENT,
  label: "Master process equipment schedule",
  type: "table",
  required,
  startsWithRow: LEAST_MACHINES,
  leastRows: LEAST_MACHINES,
  confirmRemove: true,
  movableRows: true,
  columns: [
    {
      key: "id",
      label: "Tag ID",
      type: "text",
      numbered: { prefix: "EQ-", digits: 2, keptIn: "lastEquipment" },
    },
    text("name", "Equipment Name"),
    {
      key: "unitOperations",
      label: "UOP Ref",
      type: "select",
      multiple: true,
      options: [],
      optionsFrom: [
        {
          tool: DESIGN_BASIS,
          field: unitOperationsTable.key,
          column: "id",
          describedBy: "name",
        },
      ],
      showUnpicked: "Unit operations with no machine",
      required,
    },
    text("duty", "Design Duty"),
    {
      key: "material",
      label: "Material of Constr.",
      type: "select",
      options: [...materials],
      required,
    },
    number("unitPower", "Unit Power (kW)"),
    {
      key: "quantity",
      label: "Qty",
      type: "number",
      startsAs: "1",
      required,
    },
    { ...workedOut("totalPower", "Total Power (kW)"), isShort: true },
    {
      key: "route",
      label: "OEM vs. Custom Route",
      type: "select",
      options: [BUY, CUSTOM],
      required,
    },
    workedOut("productProject", "Product project?"),
  ],
}

export const datasheetsTable: TableField = {
  key: DATASHEETS,
  label: "Key process equipment datasheet register",
  type: "table",
  required,
  startsWithRow: LEAST_DATASHEETS,
  leastRows: LEAST_DATASHEETS,
  confirmRemove: true,
  rowName: { column: "id", fallback: "Datasheet" },
  columns: [
    {
      key: "id",
      label: "Dsh ID",
      type: "text",
      numbered: { prefix: "DSH-", digits: 2, keptIn: "lastDatasheet" },
    },
    {
      key: MACHINE,
      label: "Linked Tag",
      type: "select",
      options: [],
      optionsFrom: [
        {
          tool: EQUIPMENT_SCHEDULE,
          field: EQUIPMENT,
          column: "id",
          describedBy: "name",
        },
      ],
      storesId: true,
      unique: true,
      required,
    },
    workedOut("name", "Equipment Name"),
    number("length", "Length (mm)"),
    number("width", "Width (mm)"),
    number("height", "Height (mm)"),
    number("dryMass", "Dry Mass (kg)"),
    number("operatingMass", "Operating Mass (kg)"),
    text("supply", "Electrical Supply"),
    text("interfaces", "Nozzle / Interface Spec"),
    text("finish", "Hygiene / Finish"),
    { ...workedOut("complete", "Complete?"), isShort: true },
  ],
}
