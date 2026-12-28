import type { JsonValue } from "@imhogen/engine/db/schema"
import { z } from "zod"

// What the screens P4.1 and P4.2 of 03D, their rules and their results share. The
// results are read where no screen is defined yet, so they never import a screen.

// The machines of P4.1, and the datasheets of P4.2.
export const EQUIPMENT = "equipment"

export const DATASHEETS = "datasheets"

// The unit operations P4.1 copies from P3.1, never shown.
export const UNITS = "units"

// The column of a datasheet that names its machine, by the tag alone.
export const MACHINE = "machine"

export const LEAST_MACHINES = 8

export const LEAST_DATASHEETS = 6

export const materials = [
  "AISI 304 SS",
  "AISI 316L SS",
  "AISI 304 SS / CS",
  "310S / Refractory",
  "Carbon Steel / SS",
] as const

export const BUY = "Buy (OEM/COTS)"

export const CUSTOM = "Custom (Route to AC-PD)"

export const NEEDS_ONE = "Needs one"

// What a result says of a machine, by the column it comes from.
type Fact = { key: string; label: string; unit?: string }

// From the machine's row of P4.1, in its order.
export const scheduleFacts = [
  { key: "name", label: "Equipment Name" },
  { key: "duty", label: "Design Duty" },
  { key: "material", label: "Material of Constr." },
  { key: "unitPower", label: "Unit Power", unit: "kW" },
  { key: "quantity", label: "Quantity" },
  { key: "route", label: "OEM vs. Custom Route" },
] as const satisfies readonly Fact[]

// From the datasheet that names it on P4.2.
export const datasheetFacts = [
  { key: "length", label: "Length", unit: "mm" },
  { key: "width", label: "Width", unit: "mm" },
  { key: "height", label: "Height", unit: "mm" },
  { key: "dryMass", label: "Dry mass", unit: "kg" },
  { key: "operatingMass", label: "Operating mass", unit: "kg" },
  { key: "supply", label: "Electrical Supply" },
  { key: "interfaces", label: "Nozzle / Interface Spec" },
  { key: "finish", label: "Hygiene / Finish" },
] as const satisfies readonly Fact[]

export type EquipmentKey =
  (typeof scheduleFacts)[number]["key"] | (typeof datasheetFacts)[number]["key"]

// What a cell holds when it is a number, and when it is a text that is not empty.
export const numberOf = (value: JsonValue | undefined) =>
  z.number().safeParse(value).data

export const textOf = (value: JsonValue | undefined) =>
  z.string().trim().min(1).safeParse(value).data

// A text that starts with N/A, such as "N/A (Pneumatic)".
export const isNotApplicable = (text: string) =>
  /^n\s*\/\s*a(?![a-z])/i.test(text.trim())
