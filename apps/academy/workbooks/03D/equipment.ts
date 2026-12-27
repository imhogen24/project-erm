import type { JsonObject, JsonValue } from "@imhogen/engine/db/schema"
import type { FieldError } from "@imhogen/engine/records/validate"
import { z } from "zod"

import { tableOf } from "@/lib/gate"

// What the sample equipment list of 03D, its results and its rules share, from the
// tabs P4.1 and P4.2. The results are read where no screen is defined yet, so they
// never import the screen itself.

export const EQUIPMENT = "equipment"

export const materials = [
  "AISI 304 SS",
  "AISI 316L SS",
  "AISI 304 SS / CS",
  "310S / Refractory",
  "Carbon Steel / SS",
] as const

export const BUY = "Buy (OEM/COTS)"

export const CUSTOM = "Custom (Route to AC-PD)"

type Column = {
  key: string
  label: string
  unit?: string
  type: "text" | "number" | "select"
  options?: readonly string[]
  required?: true
}

// Every column but the tag, in the order of the sheet.
export const equipmentColumns = [
  { key: "name", label: "Equipment Name", type: "text", required: true },
  { key: "duty", label: "Design Duty", type: "text", required: true },
  {
    key: "material",
    label: "Material of Constr.",
    type: "select",
    options: materials,
    required: true,
  },
  {
    key: "unitPower",
    label: "Unit Power",
    unit: "kW",
    type: "number",
    required: true,
  },
  {
    key: "route",
    label: "OEM vs. Custom Route",
    type: "select",
    options: [BUY, CUSTOM],
    required: true,
  },
  { key: "length", label: "Length", unit: "mm", type: "number" },
  { key: "width", label: "Width", unit: "mm", type: "number" },
  { key: "height", label: "Height", unit: "mm", type: "number" },
  { key: "dryMass", label: "Dry mass", unit: "kg", type: "number" },
  { key: "operatingMass", label: "Operating mass", unit: "kg", type: "number" },
  { key: "supply", label: "Electrical Supply", type: "text" },
  { key: "interfaces", label: "Nozzle / Interface Spec", type: "text" },
  { key: "finish", label: "Hygiene / Finish", type: "text" },
] as const satisfies readonly Column[]

export type EquipmentKey = (typeof equipmentColumns)[number]["key"]

// What a cell holds when it is a number, and when it is a text that is not empty.
export const numberOf = (value: JsonValue | undefined) =>
  z.number().safeParse(value).data

export const textOf = (value: JsonValue | undefined) =>
  z.string().trim().min(1).safeParse(value).data

// No size, mass or power is below zero.
export const equipmentProblems = (values: JsonObject): FieldError[] =>
  tableOf(values, EQUIPMENT).flatMap((row, index) =>
    equipmentColumns.flatMap(({ key, type }) => {
      const value = row[key]

      return type === "number" && (numberOf(value) ?? 0) < 0
        ? [
            {
              field: EQUIPMENT,
              row: index,
              column: key,
              message: "Must be 0 or more",
            },
          ]
        : []
    })
  )
