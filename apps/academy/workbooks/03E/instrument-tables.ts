import type { Column, TableField } from "@imhogen/engine/tools/define-tool"

import { EQUIPMENT } from "@/lib/equipment"
import { CONTROL_LIMITS, EQUIPMENT_SCHEDULE } from "@/lib/tool-id"

import {
  keptId,
  list,
  longText,
  NO,
  resultOf,
  text,
  workedOut,
  YES,
} from "../settled-tables"
import { VARIABLES } from "./tables"

// The tables of P5.2, which the screen, its rules and the checks read.

export const INSTRUMENTS = "instruments"

export const SHEETS = "sheets"

export const CHANNELS = "channels"

// The machines of P4.1 as this phase is judged by them, never shown.
export const MACHINES = "machines"

export const LEAST_INSTRUMENTS = 12

export const LEAST_SHEETS = 1

export const PASS = "Pass"

export const ADD_SPARE = "Add Spare"

export const NOTHING = "-"

// The kinds of channel of a PLC, in the order of the sheet.
export const channelTypes = [
  { type: "AI", description: "Analog Inputs (4-20 mA / PT100 / Type-K)" },
  { type: "AO", description: "Analog Outputs (VFD Speed / Modulating)" },
  { type: "DI", description: "Digital Inputs (E-Stop / Limit / Run Feedback)" },
  {
    type: "DO",
    description: "Digital Outputs (Solenoid / Safety Relay / Alarms)",
  },
] as const

export type ChannelType = (typeof channelTypes)[number]["type"]

const machinePick = (label: string): Column => ({
  key: "machines",
  label,
  type: "select",
  multiple: true,
  options: [],
  optionsFrom: [
    {
      tool: EQUIPMENT_SCHEDULE,
      field: EQUIPMENT,
      column: "id",
      describedBy: "name",
    },
  ],
})

const short = (key: string, label: string) => ({
  ...workedOut(key, label),
  isShort: true as const,
})

export const instrumentsTable: TableField = {
  key: INSTRUMENTS,
  label: "ISA-5.1 master instrument & control index",
  type: "table",
  required: true,
  startsWithRow: LEAST_INSTRUMENTS,
  leastRows: LEAST_INSTRUMENTS,
  rowName: { column: "id", fallback: "Instrument" },
  confirmRemove: true,
  columns: [
    keptId("Ins ID", "INS-", "lastInstrument"),
    { ...text("tag", "ISA Tag"), unique: true },
    text("description", "Instrument / Device Description"),
    // Left empty, it stands on the whole line.
    machinePick("Unit Op / Equip"),
    {
      key: "measures",
      label: "Measures",
      type: "select",
      multiple: true,
      options: [],
      optionsFrom: [
        {
          tool: CONTROL_LIMITS,
          field: VARIABLES,
          column: "id",
          describedBy: "variable",
        },
      ],
    },
    text("range", "Range / Spec"),
    text("signal", "Signal"),
    list(
      "ioType",
      "I/O Type",
      channelTypes.map(({ type }) => type)
    ),
    text("ipRating", "IP Rating"),
    workedOut("onSheets", "P&ID Sheet"),
    // "-" in a row nobody has written in, so a new screen opens with no red.
    resultOf("inPid", "In P&ID?", {
      [YES]: "good",
      [NO]: "bad",
      [NOTHING]: null,
    }),
    list("plcSync", "PLC Sync?", [YES, NO], NO, { [YES]: "good" }),
  ],
}

export const sheetsTable: TableField = {
  key: SHEETS,
  label: "P&ID sheets",
  type: "table",
  required: true,
  startsWithRow: LEAST_SHEETS,
  leastRows: LEAST_SHEETS,
  rowName: { column: "id", fallback: "Sheet" },
  confirmRemove: true,
  columns: [
    keptId("Sheet ID", "PID-", "lastSheet"),
    text("title", "Title"),
    { ...machinePick("Machines on this sheet"), required: true },
    longText("tags", "Instrument tags on this sheet"),
    { key: "drawing", label: "Drawing", type: "drawing", required: true },
  ],
}

// What is typed is needed only for a type with an active channel, which the rules ask
// for (lib/instruments.ts), so no column here is required.
export const channelsTable: TableField = {
  key: CHANNELS,
  label: "PLC I/O sizing & spare capacity",
  type: "table",
  required: true,
  onlyFixedRows: true,
  fixedRows: channelTypes.map((row) => ({ ...row })),
  columns: [
    { key: "type", label: "I/O Channel", type: "text" },
    { key: "description", label: "Description", type: "text" },
    short("active", "Active Count"),
    short("spare", "Required Spare"),
    short("needed", "Total I/O Spec"),
    { key: "module", label: "Module Selected", type: "text" },
    { key: "chosen", label: "Channels", type: "number" },
    short("ratio", "Spare Ratio"),
    {
      key: "ups",
      label: "UPS Backup?",
      type: "select",
      options: [YES, NO],
      startsAs: NO,
      tones: { [YES]: "good" },
    },
    resultOf("gate", "I/O Gate", {
      [PASS]: "good",
      [ADD_SPARE]: "bad",
      [NOTHING]: null,
    }),
  ],
}
