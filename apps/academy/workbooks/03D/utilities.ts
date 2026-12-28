import type { Column, TableField } from "@imhogen/engine/tools/define-tool"

import { studentRoles } from "@/db/schema/lists"
import { roleTitle } from "@/lib/role-names"
import { EQUIPMENT_SCHEDULE } from "@/lib/tool-id"

import {
  keptId,
  resultOf,
  rolePick,
  text,
  workedOut,
} from "../settled-tables"
import { EQUIPMENT } from "./equipment"

// What the screens P4.3 and P4.4 of 03D, their pure rules (lib/utility-balance.ts)
// and the PG-4 checks share, with no defineTool call so no app definition is needed.

export const EQUIPMENT_DEMAND = "equipmentDemand"

export const OTHER_CONSUMERS = "otherConsumers"

export const TOTAL_DEMAND = "totalDemand"

export const SITE_ADEQUACY = "siteAdequacy"

export const INFRASTRUCTURE = "infrastructure"

export const CIVIL_TIES = "civilTies"

export const DEFAULT_POWER_FACTOR = 0.85

export const LEAST_OTHER_CONSUMERS = 1

export const LEAST_INFRA = 4

export const LEAST_CIVIL = 4

export const WITHIN_SUPPLY = "Within supply"

export const DEFICIT = "Deficit"

export const WATER_TANK = "Water tank"

export const GENERATOR = "Generator"

export const COMPRESSOR = "Compressor"

export const WATER_FILTER = "Water filter"

export const OTHER_KIND = "Other"

export const measuredKinds = [
  WATER_TANK,
  GENERATOR,
  COMPRESSOR,
  WATER_FILTER,
] as const

export const infraKinds = [...measuredKinds, OTHER_KIND] as const

export type InfraKind = (typeof infraKinds)[number]

export const kindUnits: Record<InfraKind, string> = {
  [WATER_TANK]: "m³",
  [GENERATOR]: "kVA",
  [COMPRESSOR]: "Nm³/hr",
  [WATER_FILTER]: "m³/hr",
  [OTHER_KIND]: "-",
}

export const DRAFT = "Draft"

export const LOCKED = "Locked"

export const PENDING = "Pending"

export const CONFIRMED = "Confirmed"

const number = (key: string, label: string): Column => ({
  key,
  label,
  type: "number",
  required: true,
})

const shortWorkedOut = (key: string, label: string): Column => ({
  ...workedOut(key, label),
  isShort: true,
})

const readOnlyText = (key: string, label: string): Column => ({
  key,
  label,
  type: "text",
})

const demandTailColumns: Column[] = [
  number("loadFactor", "Load Factor"),
  shortWorkedOut("runningKw", "Running (kW)"),
  shortWorkedOut("apparentKva", "Apparent (kVA)"),
  number("water", "Water (m³/hr)"),
  number("air", "Comp. Air (Nm³/hr)"),
  number("thermal", "Thermal (kW)"),
]

export const equipmentDemandTable: TableField = {
  key: EQUIPMENT_DEMAND,
  label: "Equipment utility demand",
  type: "table",
  required: true,
  rowsFrom: { tool: EQUIPMENT_SCHEDULE, field: EQUIPMENT, keyedBy: "id" },
  columns: [
    {
      key: "id",
      label: "Tag ID",
      type: "text",
      systemFilled: true,
      isShort: true,
    },
    { key: "name", label: "Equipment", type: "text", systemFilled: true },
    shortWorkedOut("installedKw", "Installed (kW)"),
    ...demandTailColumns,
  ],
}

export const otherConsumersTable: TableField = {
  key: OTHER_CONSUMERS,
  label: "Other consumers",
  type: "table",
  required: true,
  startsWithRow: LEAST_OTHER_CONSUMERS,
  leastRows: LEAST_OTHER_CONSUMERS,
  confirmRemove: true,
  rowName: { column: "id", fallback: "Consumer" },
  columns: [
    keptId("Tag ID", "AUX-", "lastConsumer"),
    text("name", "Utility Consumer"),
    number("installedKw", "Installed (kW)"),
    ...demandTailColumns,
  ],
}

export const totalDemandTable: TableField = {
  key: TOTAL_DEMAND,
  label: "Total demand",
  type: "table",
  required: false,
  systemFilled: true,
  readOnly: true,
  compactReadOnly: true,
  columns: [
    readOnlyText("demand", "Demand"),
    readOnlyText("installedKw", "Installed (kW)"),
    readOnlyText("runningKw", "Running (kW)"),
    readOnlyText("apparentKva", "Apparent (kVA)"),
    readOnlyText("water", "Water (m³/hr)"),
    readOnlyText("air", "Comp. Air (Nm³/hr)"),
    readOnlyText("thermal", "Thermal (kW)"),
  ],
}

export const siteAdequacyTable: TableField = {
  key: SITE_ADEQUACY,
  label: "Site capacity adequacy check",
  type: "table",
  required: false,
  systemFilled: true,
  readOnly: true,
  compactReadOnly: true,
  columns: [
    readOnlyText("utility", "Utility"),
    readOnlyText("peakDemand", "Peak Demand"),
    readOnlyText("unit", "Unit"),
    readOnlyText("siteSupply", "Site Supply"),
    readOnlyText("spareMargin", "Spare Margin"),
    readOnlyText("utilization", "Utilization (%)"),
    {
      key: "result",
      label: "Result",
      type: "select",
      options: [WITHIN_SUPPLY, DEFICIT, "-"],
      tones: { [WITHIN_SUPPLY]: "good", [DEFICIT]: "bad" },
      warnsOn: [DEFICIT],
    },
  ],
}

export const infrastructureTable: TableField = {
  key: INFRASTRUCTURE,
  label: "Utility generation, buffer storage & filtration",
  type: "table",
  required: true,
  startsWithRow: LEAST_INFRA,
  leastRows: LEAST_INFRA,
  confirmRemove: true,
  rowName: { column: "id", fallback: "Subsystem" },
  columns: [
    keptId("Infra ID", "INF-", "lastInfra"),
    text("subsystem", "Utility Subsystem"),
    {
      key: "kind",
      label: "Kind",
      type: "select",
      options: [...infraKinds],
      required: true,
    },
    text("designBasis", "Design Basis / Autonomy"),
    {
      key: "sizedCapacity",
      label: "Sized Capacity",
      type: "number",
      usedWhen: { column: "kind", is: [...measuredKinds] },
    },
    shortWorkedOut("unit", "Unit"),
    shortWorkedOut("needed", "Needed at Peak"),
    {
      ...resultOf("bigEnough", "Big Enough?", {
        Yes: "good",
        No: "bad",
        "-": null,
      }),
      warnsOn: ["No"],
    },
    text("details", "Details"),
    text("interface", "Interface / Tie-In"),
    rolePick("owner", "Owner"),
    text("scopeBoundary", "Scope Boundary"),
    {
      key: "status",
      label: "Status",
      type: "select",
      options: [DRAFT, LOCKED],
      startsAs: DRAFT,
      required: true,
    },
  ],
}

export const civilTiesTable: TableField = {
  key: CIVIL_TIES,
  label: "Civil, foundation plinth & drainage tie-in register",
  type: "table",
  required: true,
  startsWithRow: LEAST_CIVIL,
  leastRows: LEAST_CIVIL,
  confirmRemove: true,
  rowName: { column: "id", fallback: "Civil tie-in" },
  columns: [
    keptId("Civil ID", "CIV-", "lastCivil"),
    text("requirement", "Facility / Tie-In Requirement"),
    {
      key: "equipment",
      label: "Linked Equipment",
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
      required: true,
    },
    text("designLoad", "Design Load / Spec"),
    text("hygieneSafety", "Hygiene / Safety Rule"),
    text("excludedScope", "Excluded Civil Scope"),
    {
      key: "verifiedBy",
      label: "Verified By",
      type: "select",
      options: [...studentRoles],
      optionNames: Object.fromEntries(
        studentRoles.map((role) => [role, roleTitle(role)])
      ),
      required: true,
    },
    {
      key: "status",
      label: "Status",
      type: "select",
      options: [PENDING, CONFIRMED],
      startsAs: PENDING,
      required: true,
    },
  ],
}
