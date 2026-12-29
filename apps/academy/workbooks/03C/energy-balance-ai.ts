import type { JsonObject } from "@imhogen/engine/db/schema"

import type {
  AlsoSent,
  CheckKind,
  ScreenAiCheck,
  ScreenAnswers,
  ScreenWarning,
} from "@/lib/ai-check"
import { workedCellsOf, workedTableOf } from "@/lib/ai-worked-cells"
import {
  energyBalanceOf,
  energyBalanceValues,
  evaporationShortfall,
  kwText,
  leastHeatText,
  type UnitEnergy,
} from "@/lib/energy-balance"
import type { Around } from "@/lib/live-values"
import { closureLimitOf, errorText, flowText } from "@/lib/mass-balance"
import { limitOf, withUnit } from "@/lib/project-limits"
import { DESIGN_BASIS, ENERGY_BALANCE, MASS_BALANCE } from "@/lib/tool-id"

import { unitOperationsTable } from "../unit-operations"
import {
  energyBalancesTable,
  seasonalCasesTable,
  seasonalFactorsTable,
} from "./energy-tables"

// AI-04 rules for P3.3 Energy & Sensitivity. The balances are those of the screen, CHK-05
// and CHK-06.

export const ENERGY_NOT_BALANCED = "energy_not_balanced"

export const TOO_LITTLE_HEAT = "too_little_heat"

export const NO_LOSS = "no_loss"

export const LOSS_TOO_SMALL = "loss_too_small"

const unitsOf = (values: JsonObject, { records, limits }: Around) =>
  energyBalanceOf(
    values,
    records[DESIGN_BASIS],
    records[MASS_BALANCE],
    closureLimitOf(limits)
  ).units

const imbalanceOf = ({ unitId, closureError, ...unit }: UnitEnergy) =>
  closureError === null
    ? `${unitId} does not balance: energy out with no energy in.`
    : `${unitId} does not balance: ${errorText(closureError)} off, ${kwText(unit.totalIn)} in and ${kwText((unit.usefulDuty ?? 0) + (unit.loss ?? 0))} out.`

const energyBalanceWarnings = ({
  values,
  around,
}: ScreenAnswers): ScreenWarning[] =>
  unitsOf(values, around).flatMap((unit) => {
    const { unitId, isComplete, isClosed, totalIn, loss } = unit
    const shortfall = evaporationShortfall(unit)

    const warning = (
      kind: string,
      column: string,
      sentence: string
    ): ScreenWarning => ({
      kind,
      place: {
        type: "rowCell",
        field: energyBalancesTable.key,
        rowId: unitId,
        column,
      },
      key: unitId,
      sentence,
    })

    return [
      ...(isComplete && !isClosed
        ? [warning(ENERGY_NOT_BALANCED, "usefulDuty", imbalanceOf(unit))]
        : []),
      ...(shortfall
        ? [warning(TOO_LITTLE_HEAT, "usefulDuty", shortfall)]
        : []),
      ...(isComplete && totalIn !== null && totalIn > 0 && loss === 0
        ? [warning(NO_LOSS, "loss", `${unitId} loses no energy.`)]
        : []),
    ]
  })

function energyBalanceAlsoSent({ values, around }: ScreenAnswers): AlsoSent {
  const worked = energyBalanceValues(values, around)

  return {
    results: [
      workedCellsOf(energyBalancesTable, values, worked),
      {
        title: "Evaporated water of P3.2",
        rows: unitsOf(values, around).flatMap(
          ({ unitId, evapWater, minEvapHeat }) =>
            evapWater > 0
              ? [
                  {
                    heading: unitId,
                    entries: [
                      {
                        label: "Evaporated water (kg/hr)",
                        value: flowText(evapWater),
                      },
                      {
                        label: "Least heat to evaporate it",
                        value: leastHeatText(minEvapHeat),
                      },
                    ],
                  },
                ]
              : []
        ),
      },
      workedTableOf(seasonalCasesTable, worked),
    ],
    limits: [
      {
        label: "Balance closure limit",
        value: `At most ${withUnit(limitOf("balance_closure_limit"), closureLimitOf(around.limits))}`,
      },
    ],
  }
}

export const energyBalanceKinds = {
  [ENERGY_NOT_BALANCED]: {
    name: "Does not balance",
    fallback: "Compare the heat in with the useful duty and the loss.",
    noteOnly: true,
  },
  [TOO_LITTLE_HEAT]: {
    name: "Too little heat",
    fallback: "Add heat, or check the evaporated water.",
    noteOnly: true,
  },
  [NO_LOSS]: {
    name: "No loss",
    fallback: "Every motor and hot wall loses some. Estimate it.",
    noteOnly: true,
  },
  [LOSS_TOO_SMALL]: {
    name: "Loss looks too small",
    fallback:
      "This is hot. Check how much heat its walls and the air take away.",
    noteOnly: true,
  },
} as const satisfies Record<string, CheckKind>

const inputs = ["electricalIn", "thermalIn", "usefulDuty", "loss"]

export const energyBalanceAiCheck: ScreenAiCheck = {
  toolId: ENERGY_BALANCE,
  tables: {
    [energyBalancesTable.key]: { sent: ["id", ...inputs], editable: [] },
    [seasonalFactorsTable.key]: {
      sent: [
        "id",
        "scenario",
        "feedMoisture",
        "evapFactor",
        "thermalFactor",
        "electricalFactor",
        "productFactor",
      ],
      editable: [],
    },
  },
  otherScreens: [
    {
      toolId: DESIGN_BASIS,
      tables: {
        [unitOperationsTable.key]: ["id", "name", "function", "temperature"],
      },
    },
  ],
  alsoSent: energyBalanceAlsoSent,
  kinds: [LOSS_TOO_SMALL],
  instructions: `Review the energy of each unit operation. Power is in kW. Write notes only; never propose cell changes.
- loss_too_small (on energyBalances, cell loss): flag a unit with Thermal Heat In above 0 that is hot or moves warm air, by its name, function and Op. Temp, when its loss does not fit that. Quote the loss. Never flag a unit without heat in, or one with a loss of 0.
- For a unit that does not balance in <warnings>, say which of its four numbers to look at first. For one with no loss, say from its name where it loses energy. For one with too little heat, compare its useful duty with its evaporated water.`,
  sentText:
    "The energy balances and seasonal cases with their results and limit, the units and the evaporated water are sent to Anthropic, an AI service.",
  warnings: { find: energyBalanceWarnings },
  checkSuggestion({ kind, tableKey, rowId, held }, { sent }) {
    const cells = (sent.screen.tables[energyBalancesTable.key] ?? []).find(
      ({ key }) => key === rowId
    )?.cells

    if (
      kind !== LOSS_TOO_SMALL ||
      tableKey !== energyBalancesTable.key ||
      !("loss" in held) ||
      !cells ||
      !(Number(cells.thermalIn) > 0)
    ) {
      return "drop"
    }

    // The app says already that it loses nothing.
    const hasNoLoss =
      inputs.every((key) => cells[key]) && Number(cells.loss) === 0

    return hasNoLoss ? "drop" : "keep"
  },
}
