import type { Column, TableField } from "@imhogen/engine/tools/define-tool"

import { DESIGN_BASIS } from "@/lib/tool-id"

import { unitOperationsTable } from "../unit-operations"

// The tables of P3.2 as data. The screen, the live calculations and the checks
// (lib/mass-balance.ts) all read from these so nothing here needs the server.

export const LEAST_STREAMS = 10

export const PLANT_IN = "Plant IN"

export const PLANT_OUT = "Plant OUT"

export const INTERNAL = "Internal"

export const boundaryTypes = [PLANT_IN, PLANT_OUT, INTERNAL] as const

export const RAW_MATERIAL = "Raw material"

export const PRODUCT = "Product"

export const EVAPORATED_WATER = "Evaporated water"

export const OTHER = "Other"

export const streamRoles = [
  RAW_MATERIAL,
  PRODUCT,
  EVAPORATED_WATER,
  OTHER,
] as const

export const CLOSED = "Closed"

export const UNBALANCED = "Unbalanced"

export const NO_STREAM_IN = "No stream in"

export const NO_STREAM_OUT = "No stream out"

const unitSource = [
  {
    tool: DESIGN_BASIS,
    field: unitOperationsTable.key,
    column: "id",
    describedBy: "name",
  },
]

const systemText = (key: string, label: string): Column => ({
  key,
  label,
  type: "text",
  systemFilled: true,
})

const readOnlyText = (key: string, label: string): Column => ({
  key,
  label,
  type: "text",
})

export const streamsTable: TableField = {
  key: "streams",
  label: "Stream-by-stream material balance",
  type: "table",
  required: true,
  startsWithRow: LEAST_STREAMS,
  leastRows: LEAST_STREAMS,
  confirmRemove: true,
  columns: [
    {
      key: "id",
      label: "Stream ID",
      type: "text",
      numbered: { prefix: "S-", digits: 2, keptIn: "lastStream" },
    },
    {
      key: "name",
      label: "Stream Name",
      type: "text",
      required: true,
    },
    {
      key: "boundary",
      label: "Boundary Type",
      type: "select",
      options: [...boundaryTypes],
      required: true,
    },
    {
      key: "fromUnit",
      label: "From Unit",
      type: "select",
      options: [],
      optionsFrom: unitSource,
      storesId: true,
      usedWhen: { column: "boundary", is: [PLANT_OUT, INTERNAL] },
    },
    {
      key: "toUnit",
      label: "To Unit",
      type: "select",
      options: [],
      optionsFrom: unitSource,
      storesId: true,
      usedWhen: { column: "boundary", is: [PLANT_IN, INTERNAL] },
    },
    {
      key: "role",
      label: "Stream Role",
      type: "select",
      options: [...streamRoles],
      startsAs: OTHER,
      required: true,
    },
    {
      key: "drySolids",
      label: "Dry Solids (kg/hr)",
      type: "number",
      required: true,
    },
    {
      key: "water",
      label: "Water (kg/hr)",
      type: "number",
      required: true,
    },
    systemText("totalFlow", "Total Flow (kg/hr)"),
    systemText("moistureWb", "Moist % (WB)"),
    systemText("moistureDb", "Moist % (DB)"),
    {
      key: "temperature",
      label: "Temp (°C)",
      type: "number",
      required: true,
    },
    {
      key: "notes",
      label: "Notes",
      type: "text",
    },
  ],
}

export const plantClosureTable: TableField = {
  key: "plantClosure",
  label: "Overall plant mass conservation",
  type: "table",
  required: false,
  systemFilled: true,
  readOnly: true,
  compactReadOnly: true,
  columns: [
    readOnlyText("material", "Material"),
    readOnlyText("plantIn", "Plant In (kg/hr)"),
    readOnlyText("plantOut", "Plant Out (kg/hr)"),
    readOnlyText("error", "Error (%)"),
    readOnlyText("limit", "Limit"),
    {
      key: "result",
      label: "Result",
      type: "select",
      options: [CLOSED, UNBALANCED, "-"],
      tones: { [CLOSED]: "good", [UNBALANCED]: "bad" },
      warnsOn: [UNBALANCED],
    },
  ],
}

export const unitClosuresTable: TableField = {
  key: "unitClosures",
  label: "Unit-by-unit boundary mass closure",
  type: "table",
  required: false,
  systemFilled: true,
  readOnly: true,
  compactReadOnly: true,
  columns: [
    readOnlyText("unitId", "Unit ID"),
    readOnlyText("unitOperation", "Unit Operation"),
    readOnlyText("inputStreams", "Input Streams"),
    readOnlyText("outputStreams", "Output Streams"),
    readOnlyText("massIn", "Mass In (kg/hr)"),
    readOnlyText("massOut", "Mass Out (kg/hr)"),
    readOnlyText("delta", "Delta (kg/hr)"),
    readOnlyText("drySolidsError", "Dry Solids Error"),
    readOnlyText("waterError", "Water Error"),
    readOnlyText("totalError", "Total Error"),
    {
      key: "unitGate",
      label: "Unit Gate",
      type: "select",
      options: [CLOSED, UNBALANCED, NO_STREAM_IN, NO_STREAM_OUT],
      tones: {
        [CLOSED]: "good",
        [UNBALANCED]: "bad",
        [NO_STREAM_IN]: "bad",
        [NO_STREAM_OUT]: "bad",
      },
      warnsOn: [UNBALANCED, NO_STREAM_IN, NO_STREAM_OUT],
    },
  ],
}
