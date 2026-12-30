import type {
  AlsoSent,
  CheckKind,
  ScreenAiCheck,
  ScreenAnswers,
  ScreenWarning,
  WorkbookAiCheck,
} from "@/lib/ai-check"
import {
  hasNumber,
  isOnCell,
  NEVER_SAFE,
  sentRowOf,
  workedColumns,
} from "@/lib/ai-rule-parts"
import {
  datasheetValues,
  machinesOf,
  powerText,
  scheduleValues,
} from "@/lib/equipment"
import { flowText, moistureText } from "@/lib/mass-balance"
import { underpoweredUnits } from "@/lib/motor-power"
import { EQUIPMENT_DATASHEETS, EQUIPMENT_SCHEDULE } from "@/lib/tool-id"

import { EQUIPMENT, MACHINE, UNITS } from "./equipment"
import { datasheetsTable, scheduleTable } from "./tables"

// The AI helper of 03D: Equipment Schedule (03D-P4.1) and Equipment Datasheets (03D-P4.2).
// Pure functions: runs in the browser and on the server, never imports server/.

export const TOO_LITTLE_POWER = "too_little_motor_power"

export const MAY_RUST = "may_rust_in_food"

export const DUTY_NOT_IN_BALANCE = "duty_not_in_balance"

export const NO_CONNECTION_SIZE = "connection_without_size"

export const NO_FINISH = "finish_not_said"

function scheduleWarnings({ values, around }: ScreenAnswers): ScreenWarning[] {
  // The page does not get the units with the answers (scheduleValues).
  const held = values[UNITS] ? values : around.records[EQUIPMENT_SCHEDULE]

  return underpoweredUnits(
    machinesOf(values, held),
    around.balance?.units ?? []
  ).map(({ unitId, power, needed, machines }) => ({
    kind: TOO_LITTLE_POWER,
    place: { type: "table", field: EQUIPMENT },
    key: unitId,
    sentence: `${unitId} has ${powerText(power)} of machines. The energy balance gives it ${powerText(needed)}.`,
    watchedCells: {
      machines: machines.join(", "),
      power: String(power),
      needed: String(needed),
    },
  }))
}

const amount = (value: number | null, unit: string) =>
  value === null ? undefined : `${flowText(value)} ${unit}`

function scheduleAlsoSent({ values, around }: ScreenAnswers): AlsoSent {
  const { streams = [], units = [] } = around.balance ?? {}

  return {
    results: [
      workedColumns(scheduleTable, {
        values,
        worked: scheduleValues(values, around),
      }),
      {
        title: "Approved streams of P3",
        rows: streams.map((stream) => ({
          heading: stream.id,
          entries: [
            { label: "Stream", value: stream.name },
            { label: "From", value: stream.fromUnit },
            { label: "To", value: stream.toUnit },
            { label: "Total flow", value: amount(stream.total, "kg/hr") },
            { label: "Water", value: amount(stream.water, "kg/hr") },
            {
              label: "Moisture (wet basis)",
              value:
                stream.moistureWb === null
                  ? undefined
                  : moistureText(stream.moistureWb),
            },
            { label: "Temperature", value: amount(stream.temperature, "°C") },
          ],
        })),
      },
      {
        title: "Approved energy balance of P3",
        rows: units.map((unit) => ({
          heading: unit.unitId,
          entries: [
            { label: "Unit Operation", value: unit.unitOperation },
            { label: "Electrical in", value: amount(unit.electricalIn, "kW") },
            { label: "Heat in", value: amount(unit.thermalIn, "kW") },
            { label: "Useful duty", value: amount(unit.usefulDuty, "kW") },
          ],
        })),
      },
      ...(around.balance
        ? [
            {
              title: "Approved peak wet-season case of P3",
              rows: [
                {
                  heading: "Peak case",
                  entries: [
                    { label: "Size each machine for", value: around.peak },
                  ],
                },
              ],
            },
          ]
        : []),
    ],
  }
}

const scheduleAiCheck: ScreenAiCheck = {
  toolId: EQUIPMENT_SCHEDULE,
  tables: {
    [EQUIPMENT]: {
      sent: [
        "id",
        "name",
        "unitOperations",
        "duty",
        "material",
        "unitPower",
        "quantity",
        "route",
      ],
      editable: [],
    },
  },
  alsoSent: scheduleAlsoSent,
  kinds: [MAY_RUST, DUTY_NOT_IN_BALANCE],
  refusedWords: NEVER_SAFE,
  instructions: `Review the machines of a new process line against its approved balance in the worked results. Write notes only; never propose cell changes. Never state that anything is safe.
- ${MAY_RUST} (on ${EQUIPMENT}, cell material): flag a machine that touches wet food when its Material of Constr. holds plain steel (CS or Carbon Steel). Leave out a machine that touches only air, fuel or dry product.
- ${DUTY_NOT_IN_BALANCE} (on ${EQUIPMENT}, cell duty): flag a Design Duty that names another flow, moisture or heat than the approved streams, the energy balance or the peak case. Say the number of the balance in why, exactly as it was sent.
- For ${TOO_LITTLE_POWER} warnings in <warnings>, say which motor of that unit operation to look at, or what to check in the energy balance.`,
  sentText:
    "The machines, and the approved streams, energy balance and peak case of P3, are sent to Anthropic, an AI service.",
  warnings: { find: scheduleWarnings },
  checkSuggestion(suggestion, { sent, isWhyRefused }) {
    if (suggestion.kind === MAY_RUST) {
      const material = sentRowOf(suggestion, sent)?.cells.material ?? ""

      return isOnCell(suggestion, EQUIPMENT, "material") &&
        (/\bCS\b/.test(material) || /\bcarbon steel\b/i.test(material))
        ? "keep"
        : "drop"
    }

    return suggestion.kind === DUTY_NOT_IN_BALANCE &&
      isOnCell(suggestion, EQUIPMENT, "duty") &&
      !isWhyRefused &&
      hasNumber(suggestion.reason)
      ? "keep"
      : "drop"
  },
}

const datasheetsAiCheck: ScreenAiCheck = {
  toolId: EQUIPMENT_DATASHEETS,
  tables: {
    [datasheetsTable.key]: {
      sent: [
        "id",
        MACHINE,
        "length",
        "width",
        "height",
        "dryMass",
        "operatingMass",
        "supply",
        "interfaces",
        "finish",
      ],
      editable: [],
    },
  },
  otherScreens: [
    {
      toolId: EQUIPMENT_SCHEDULE,
      tables: { [EQUIPMENT]: ["id", "name", "duty", "material"] },
    },
  ],
  alsoSent: ({ values, around }) => ({
    results: [
      workedColumns(datasheetsTable, {
        values,
        worked: datasheetValues(values, around),
      }),
    ],
  }),
  kinds: [NO_CONNECTION_SIZE, NO_FINISH],
  refusedWords: NEVER_SAFE,
  instructions: `Review the datasheets of the machines of a new process line. Write notes only; never propose cell changes. Never state that anything is safe.
- ${NO_CONNECTION_SIZE} (on ${datasheetsTable.key}, cell interfaces): flag a pipe, hose or duct that is named without its diameter. A chute or hopper with its length and width has its size.
- ${NO_FINISH} (on ${datasheetsTable.key}, cell finish): flag a machine that touches food when the text names neither a surface nor a way of cleaning.`,
  sentText:
    "The datasheets, without the arrangement drawing, and the names, duties and materials of the machines are sent to Anthropic, an AI service.",
  checkSuggestion(suggestion) {
    const column = suggestion.kind === NO_FINISH ? "finish" : "interfaces"

    return isOnCell(suggestion, datasheetsTable.key, column) ? "keep" : "drop"
  },
}

export const kinds03D = {
  [TOO_LITTLE_POWER]: {
    name: "Too little motor power",
    fallback: "Check the size of the motor, or the energy balance.",
    noteOnly: true,
  },
  [MAY_RUST]: {
    name: "May rust in food",
    fallback:
      "Wet food touches this machine. Say which parts are stainless steel.",
    noteOnly: true,
  },
  [DUTY_NOT_IN_BALANCE]: {
    name: "Duty does not match the balance",
    // Never shown: without the AI's own sentence and its number the note is dropped.
    fallback: "",
    noteOnly: true,
  },
  [NO_CONNECTION_SIZE]: {
    name: "Connection without a size",
    fallback: "Give the diameter of each connection.",
    noteOnly: true,
  },
  [NO_FINISH]: {
    name: "Finish not said",
    fallback: "Say how the surfaces that touch food are finished and cleaned.",
    noteOnly: true,
  },
} as const satisfies Record<string, CheckKind>

export const aiCheck: WorkbookAiCheck = {
  kinds: kinds03D,
  screens: {
    [EQUIPMENT_SCHEDULE]: scheduleAiCheck,
    [EQUIPMENT_DATASHEETS]: datasheetsAiCheck,
  },
}
