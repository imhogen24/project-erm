import type { JsonObject } from "@imhogen/engine/db/schema"

import type {
  CarriedFact,
  CarriedRequirement,
  CarriedResult,
  CarriedTarget,
} from "@/lib/carried-result"
import { tableOf } from "@/lib/gate"
import { phaseTitle } from "@/lib/project-routes"
import type { ResultsOf } from "@/lib/results"
import { EQUIPMENT_DATASHEETS, EQUIPMENT_SCHEDULE } from "@/lib/tool-id"
import { AT_MOST, IS } from "@/lib/spec-lists"

import {
  CUSTOM,
  DATASHEETS,
  datasheetFacts,
  EQUIPMENT,
  isNotApplicable,
  MACHINE,
  numberOf,
  scheduleFacts,
  textOf,
  type EquipmentKey,
} from "./equipment"

// A text worth carrying: an empty one, and one that starts with N/A, ask nothing.
const textIn = (row: JsonObject, key: EquipmentKey) => {
  const text = textOf(row[key])

  return text && !isNotApplicable(text) ? text : undefined
}

const numberIn = (row: JsonObject, key: EquipmentKey) => {
  const value = numberOf(row[key])

  return value && value > 0 ? value : undefined
}

// Ends in one full stop, whether or not the person typed it.
const sentence = (text: string) => `${text.replace(/[.\s]+$/, "")}.`

function requirementsOf(row: JsonObject): CarriedRequirement[] {
  const duty = textIn(row, "duty")
  const material = textIn(row, "material")

  const sizes = (["length", "width", "height"] as const).flatMap(
    (key) => numberIn(row, key) ?? []
  )

  const interfaces = textIn(row, "interfaces")
  const supply = textIn(row, "supply")
  const finish = textIn(row, "finish")

  return [
    ...(duty ? [`Meet the design duty: ${duty}`] : []),
    ...(material ? [`Use this material: ${material}`] : []),
    ...(sizes.length === 3
      ? [
          `Fit the space kept for it in the line: ${sizes.join(" x ")} mm (length x width x height)`,
        ]
      : []),
    ...(interfaces ? [`Connect to the line: ${interfaces}`] : []),
    ...(supply ? [`Run on the plant's electrical supply: ${supply}`] : []),
    ...(finish ? [`Meet this hygiene and finish: ${finish}`] : []),
  ].map((statement) => ({ statement: sentence(statement), priority: "F" }))
}

const mostOf = [
  ["length", "Maximum machine length", "Pr6 Mfg/Assy", "mm"],
  ["width", "Maximum machine width", "Pr6 Mfg/Assy", "mm"],
  ["height", "Maximum machine height", "Pr6 Mfg/Assy", "mm"],
  ["operatingMass", "Maximum operating mass", "Pr6 Mfg/Assy", "kg"],
  ["unitPower", "Maximum motor draw", "Pr7 Economic", "kW"],
] as const

function targetsOf(row: JsonObject): CarriedTarget[] {
  const material = textIn(row, "material")

  return [
    ...mostOf.flatMap(([key, parameter, property, unit]): CarriedTarget[] => {
      const target = numberIn(row, key)

      return target === undefined
        ? []
        : [
            {
              property,
              parameter,
              comparison: AT_MOST,
              target,
              unit,
              priority: "F",
            },
          ]
    }),
    ...(material
      ? [
          {
            property: "Pr5 Safety/Reg",
            parameter: "Material",
            comparison: IS,
            targetText: material,
            priority: "F",
          } as const,
        ]
      : []),
  ]
}

// Every filled-in column, a 0 and an N/A too: the facts say what the row says.
function factsOf(row: JsonObject, id: string): CarriedFact[] {
  const columns = [...scheduleFacts, ...datasheetFacts].flatMap(
    (column): CarriedFact[] => {
      const value = numberOf(row[column.key]) ?? textOf(row[column.key])

      return value !== undefined
        ? [
            {
              key: column.key,
              label: column.label,
              value,
              ...("unit" in column && { unit: column.unit }),
            },
          ]
        : []
    }
  )

  return [{ key: "id", label: "Tag ID", value: id }, ...columns]
}

// One result for each machine that cannot be bought: a product design project
// designs it. A machine that needs several of its kind still gives one, for one of them.
// For development and tests, until the workbook has all its screens.
export const unfinishedResults: ResultsOf = ({ project, phase, records }) =>
  tableOf(records[EQUIPMENT_SCHEDULE], EQUIPMENT)
    .filter((machine) => machine.route === CUSTOM)
    .map((machine): CarriedResult => {
      // Its datasheet has an ID and a worked-out name of its own, so the machine's win.
      const row = {
        ...tableOf(records[EQUIPMENT_DATASHEETS], DATASHEETS).find(
          (sheet) => sheet[MACHINE] === machine.id
        ),
        ...machine,
      }

      const id = String(row.id)
      const name = String(row.name).trim()
      const duty = String(row.duty).trim()

      return {
        id,
        name,
        duty,
        track: "AC-PD",
        problemStatement: [
          `The line "${project}" needs a custom machine: ${sentence(name)}`,
          ...(textIn(row, "duty") ? [`Its duty is ${sentence(duty)}`] : []),
        ].join(" "),
        background: `Custom machine ${id} of "${project}", from ${phaseTitle(phase)}.`,
        facts: factsOf(row, id),
        requirements: requirementsOf(row),
        targets: targetsOf(row),
      }
    })
