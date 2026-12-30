import type {
  AlsoSent,
  CheckKind,
  ScreenAiCheck,
  ScreenAnswers,
  ScreenWarning,
} from "@/lib/ai-check"
import { workedCellsOf, workedTableOf } from "@/lib/ai-worked-cells"
import {
  closureLimitOf,
  failureDetail,
  flowText,
  massBalanceValues,
  plantBalance,
  streamsOf,
  unitBalances,
  type CheckedStream,
  type PlantBalance,
  type UnitBalance,
} from "@/lib/mass-balance"
import { limitOf, withUnit } from "@/lib/project-limits"
import { sameGapsOf, type SameGap } from "@/lib/same-gap"
import { DESIGN_BASIS, MASS_BALANCE } from "@/lib/tool-id"

import { unitOperationsTable } from "../unit-operations"
import { isAboutMoisture, WET_DRY_BASIS } from "./design-basis-ai"
import {
  INTERNAL,
  plantClosureTable,
  streamsTable,
  unitClosuresTable,
} from "./mass-balance-tables"
import { designBasisTable, otherParametersTable } from "./tables"

// AI-04 rules for P3.2 Mass Balance Streams. The balances are those of the closure tables
// and of CHK-03.

export const MASS_NOT_BALANCED = "mass_not_balanced"

export const SAME_GAP = "same_gap"

const partNames = {
  water: "water",
  drySolids: "dry solids",
} satisfies Record<SameGap["gaps"][number]["part"], string>

const balanceOf = {
  "dry solids": "drySolids",
  water: "water",
  "total mass": "total",
} as const

// "UOP-02 does not balance: water is 2.907% off, 688 kg/hr in and 668 kg/hr out."
function sentenceOf(
  name: string,
  balance: Pick<PlantBalance | UnitBalance, "drySolids" | "water" | "total">,
  failure: NonNullable<UnitBalance["worstFailure"]>
) {
  const { inFlow, outFlow } = balance[balanceOf[failure.label]]

  return `${name} does not balance: ${failureDetail(failure)}, ${flowText(inFlow)} kg/hr in and ${flowText(outFlow)} kg/hr out.`
}

// The flows that go into a balance.
const flowsOf = (streams: readonly CheckedStream[]) =>
  Object.fromEntries(
    streams.map(({ id, drySolids, water }) => [id, `${drySolids}, ${water}`])
  )

// "both miss 20 kg/hr of water", or "both have 20 kg/hr of water too much".
function gapWords(gaps: SameGap["gaps"]) {
  const listed = (sign: 1 | -1) =>
    gaps
      .filter(({ missing }) => missing * sign > 0)
      .map(
        ({ part, missing }) =>
          `${flowText(Math.abs(missing))} kg/hr of ${partNames[part]}`
      )
      .join(" and ")

  const missed = listed(1)
  const extra = listed(-1)

  return [
    ...(missed ? [`miss ${missed}`] : []),
    ...(extra ? [`have ${extra} too much`] : []),
  ].join(" and ")
}

function massBalanceWarnings({
  values,
  around,
}: ScreenAnswers): ScreenWarning[] {
  const basis = around.records[DESIGN_BASIS]
  const limit = closureLimitOf(around.limits)
  const streams = streamsOf(values, basis)
  const finished = streams.filter(({ isFinished }) => isFinished)
  const plant = plantBalance(streams, limit)
  const units = unitBalances(streams, basis, limit)

  return [
    ...sameGapsOf(streams, units).map(
      ({ streamId, fromUnit, toUnit, gaps }): ScreenWarning => ({
        kind: SAME_GAP,
        place: {
          type: "rowCell",
          field: streamsTable.key,
          rowId: streamId,
          column: gaps[0]!.part,
        },
        key: streamId,
        sentence: `${streamId} runs from ${fromUnit} to ${toUnit}, and both ${gapWords(gaps)}.`,
      })
    ),
    ...(plant.worstFailure
      ? [
          {
            kind: MASS_NOT_BALANCED,
            place: { type: "table" as const, field: plantClosureTable.key },
            key: "plant",
            sentence: sentenceOf("The plant", plant, plant.worstFailure),
            watchedCells: flowsOf(
              finished.filter(({ boundary }) => boundary !== INTERNAL)
            ),
          },
        ]
      : []),
    ...units.flatMap((unit): ScreenWarning[] =>
      unit.worstFailure
        ? [
            {
              kind: MASS_NOT_BALANCED,
              place: { type: "table", field: unitClosuresTable.key },
              key: unit.unitId,
              sentence: sentenceOf(unit.unitId, unit, unit.worstFailure),
              watchedCells: flowsOf(
                finished.filter(
                  ({ fromUnit, toUnit }) =>
                    fromUnit === unit.unitId || toUnit === unit.unitId
                )
              ),
            },
          ]
        : []
    ),
  ]
}

function massBalanceAlsoSent({ values, around }: ScreenAnswers): AlsoSent {
  const worked = massBalanceValues(values, around)

  return {
    results: [
      workedCellsOf(streamsTable, values, worked),
      workedTableOf(plantClosureTable, worked),
      workedTableOf(unitClosuresTable, worked),
    ],
    limits: [
      {
        label: "Balance closure limit",
        value: `At most ${withUnit(limitOf("balance_closure_limit"), closureLimitOf(around.limits))}`,
      },
    ],
  }
}

export const massBalanceKinds = {
  [MASS_NOT_BALANCED]: {
    name: "Does not balance",
    fallback: "Follow this part through every stream of the unit.",
    noteOnly: true,
  },
  [SAME_GAP]: {
    name: "Same gap on both sides",
    fallback: "Check this stream first.",
    noteOnly: true,
  },
} as const satisfies Record<string, CheckKind>

const basisColumns = ["id", "parameter", "value", "unit", "standard", "note"]

export const massBalanceAiCheck: ScreenAiCheck = {
  toolId: MASS_BALANCE,
  tables: {
    [streamsTable.key]: {
      sent: [
        "id",
        "name",
        "boundary",
        "fromUnit",
        "toUnit",
        "role",
        "drySolids",
        "water",
        "temperature",
        "notes",
      ],
      editable: [],
      rowLinks: {
        fromUnit: [{ toolId: DESIGN_BASIS, table: unitOperationsTable.key }],
        toUnit: [{ toolId: DESIGN_BASIS, table: unitOperationsTable.key }],
      },
    },
  },
  otherScreens: [
    {
      toolId: DESIGN_BASIS,
      tables: {
        [designBasisTable.key]: basisColumns,
        [otherParametersTable.key]: basisColumns,
        [unitOperationsTable.key]: ["id", "name"],
      },
    },
  ],
  alsoSent: massBalanceAlsoSent,
  kinds: [WET_DRY_BASIS],
  instructions: `Review the streams of a new line. Flows are in kg/hr, split into dry solids and water. Write notes only; never propose cell changes.
- wet_dry_basis (on streams, cell notes): flag a moisture in Notes that is given on dry basis (DB) where the design basis uses wet basis (WB), or that does not say which basis it is on. Quote the moisture with its number, and name the Moist % (WB) of that stream from <worked_results> in why.
- For a plant or a unit that does not balance in <warnings>, name the stream to look at first. For a stream with the same gap on both sides, compare it with the streams before and after it. Never say what a flow should be unless that number was sent.`,
  sentText:
    "The streams with their flows, moistures and notes, the balances and their limit, and the design basis and units are sent to Anthropic, an AI service.",
  warnings: { find: massBalanceWarnings },
  checkSuggestion: ({ kind, held, quote }, { sent }) =>
    kind === WET_DRY_BASIS &&
    Object.keys(held).every((cell) => cell === "notes") &&
    isAboutMoisture(quote, sent)
      ? "keep"
      : "drop",
}
