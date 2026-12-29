import { picksOf } from "@imhogen/engine/fields/multi-pick"

import type {
  AlsoSent,
  AnsweredSuggestion,
  CheckKind,
  ScreenAiCheck,
  ScreenAnswers,
  ScreenWarning,
  SentAnswers,
  WorkbookAiCheck,
} from "@/lib/ai-check"
import { deviationsOf, safetyChecksOf } from "@/lib/build-safety"
import { changeOrdersOf } from "@/lib/change-orders"
import { tableOf } from "@/lib/gate"
import { kitPartsComparisonsOf } from "@/lib/kit-parts-cost"
import { limitOf, rounded, withUnit } from "@/lib/project-limits"
import { textIn } from "@/lib/proto-kit"
import { prototypeTestsOf, withSpecifications } from "@/lib/prototype-tests"
import { isRowStarted } from "@/lib/started-rows"
import { BUILD_SAFETY, MASTER_BOM, PROTO_KIT, TEST_VS_SPEC } from "@/lib/tool-id"

import { changeOrdersTable } from "./change-order-table"
import { FAIL, MINOR, PASS } from "./lists"
import { deviationsTable, kitsTable, safetyTable } from "./tables"
import { testsTable } from "./test-table"

// AI-04 helper rules for 02F: Proto Plan & Kit (02F-P6.1), Build & Safety (02F-P6.2),
// and Test vs Spec & ECO (02F-P6.3). Pure functions: never imports server/.

export const KIT_COSTS_MORE = "kit_costs_more"

export const KIT_COSTS_LESS = "kit_costs_less"

export const OPEN_DEVIATION = "open_deviation"

export const FAILED_SAFETY_CHECK = "failed_safety_check"

export const FAILED_TEST = "failed_test"

export const OPEN_CHANGE_ORDER = "open_change_order"

export const NOT_PART_IN_PARTS_LIST = "not_part_in_parts_list"

export const DOES_NOT_MEET_TARGET = "does_not_meet_target"

export const LOOKS_MORE_SERIOUS = "looks_more_serious"

export const DOES_NOT_FIX_CAUSE = "does_not_fix_cause"

export const SAFETY_TEST_ADVICE =
  "Keep the power off. Repair it and test it again."

const REFUSED_WORDS = ["safe", "safely", "harmless"] as const

const BOM_PARTS = "parts"

const budgetLimit = limitOf("prototype_budget_cap")

const ghs = (amount: number) => withUnit(budgetLimit, amount)

const escaped = (word: string) => word.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")

const hasId = (text: string, id: string) =>
  new RegExp(
    `(?<![\\p{L}\\p{N}_-])${escaped(id)}(?![\\p{L}\\p{N}_-])`,
    "iu"
  ).test(text)

const targetWords = (target: string) =>
  target.replace(/^(At least|At most|Between|Exactly)\b/, (word) =>
    word.toLowerCase()
  )

function protoKitWarnings({ values, around }: ScreenAnswers): ScreenWarning[] {
  return kitPartsComparisonsOf(values, around.records[MASTER_BOM]).flatMap(
    ({ id, kitCost, partsCost, standing }) =>
      standing === "within"
        ? []
        : [
            {
              kind: standing === "more" ? KIT_COSTS_MORE : KIT_COSTS_LESS,
              place: {
                type: "rowCell",
                field: kitsTable.key,
                rowId: id,
                column: "cost",
              },
              key: id,
              sentence: `${id} costs ${ghs(kitCost)}. The parts list gives ${ghs(partsCost)} for its parts.`,
            },
          ]
  )
}

function protoKitAlsoSent({ values, around }: ScreenAnswers): AlsoSent {
  const comparisons = kitPartsComparisonsOf(values, around.records[MASTER_BOM])

  return {
    results: [
      {
        title: "Kit cost against Master BOM parts",
        rows: comparisons.map(({ id, partsCost, difference }) => ({
          heading: id,
          entries: [
            { label: "Parts cost in BOM", value: ghs(partsCost) },
            {
              label: "Difference",
              value: `${rounded(Math.abs(difference) * 100).toFixed(1)}%`,
            },
          ],
        })),
      },
    ],
  }
}

const protoKitAiCheck: ScreenAiCheck = {
  toolId: PROTO_KIT,
  tables: {
    [kitsTable.key]: {
      sent: [
        "id",
        "name",
        "parts",
        "tier",
        "makeBuy",
        "quantity",
        "cost",
        "certified",
      ],
      editable: [],
    },
  },
  otherScreens: [
    {
      toolId: MASTER_BOM,
      tables: {
        [BOM_PARTS]: ["id", "name", "makeBuy", "quantity", "unitCost"],
      },
    },
  ],
  alsoSent: protoKitAlsoSent,
  kinds: [NOT_PART_IN_PARTS_LIST],
  refusedWords: REFUSED_WORDS,
  instructions: `Review the prototype kits against the Master BOM parts in context. Write notes only; never propose cell changes.
- not_part_in_parts_list (on kits, cell name): flag a kit whose Subsystem / Kit Package names a different size, rating or component than the BOM parts picked in its Parts column. Name at least one BOM-xx row ID from that kit's Parts in why.
- For kit_costs_more or kit_costs_less warnings in <warnings>, advise checking the kit quote or the BOM unit costs of its parts.`,
  sentText:
    "The prototype kits (without kit status or build steps) and Master BOM parts are sent to Anthropic, an AI service.",
  warnings: {
    find: protoKitWarnings,
  },
  checkSuggestion(suggestion, { sent, isWhyRefused }) {
    if (
      suggestion.kind !== NOT_PART_IN_PARTS_LIST ||
      isWhyRefused ||
      suggestion.tableKey !== kitsTable.key ||
      suggestion.rowId === null ||
      !("name" in suggestion.held)
    ) {
      return "drop"
    }

    const kitRow = (sent.screen.tables[kitsTable.key] ?? []).find(
      ({ key }) => key === suggestion.rowId
    )

    if (!kitRow) {
      return "drop"
    }

    const bomRows = sent.otherScreens[MASTER_BOM]?.tables[BOM_PARTS] ?? []

    const namedBomIds = bomRows
      .filter(({ key }) => hasId(suggestion.reason, key))
      .map(({ key }) => key)

    if (namedBomIds.length === 0) {
      return "drop"
    }

    const kitParts = new Set(picksOf(kitRow.cells.parts))

    return namedBomIds.every((id) => kitParts.has(id)) ? "keep" : "drop"
  },
}

function buildSafetyWarnings({ values }: ScreenAnswers): ScreenWarning[] {
  const rawDeviations = tableOf(values, deviationsTable.key)

  const deviationWarnings: ScreenWarning[] = deviationsOf(values).flatMap(
    (deviation, index) => {
      if (!deviation.isStarted || deviation.isClosed || deviation.id === "") {
        return []
      }

      const severity = textIn(rawDeviations[index], "severity")

      const sentence =
        severity !== ""
          ? `${deviation.id} is open, and it is ${severity}.`
          : `${deviation.id} is open.`

      return [
        {
          kind: OPEN_DEVIATION,
          place: {
            type: "rowCell",
            field: deviationsTable.key,
            rowId: deviation.id,
            column: "status",
          },
          key: deviation.id,
          sentence,
        },
      ]
    }
  )

  const safetyWarnings: ScreenWarning[] = safetyChecksOf(values).flatMap(
    (check) =>
      check.isFailed && check.id !== ""
        ? [
            {
              kind: FAILED_SAFETY_CHECK,
              place: {
                type: "rowCell",
                field: safetyTable.key,
                rowId: check.id,
                column: "result",
              },
              key: check.id,
              sentence: `${check.id} failed.`,
              noAiAdvice: true,
            },
          ]
        : []
  )

  return [...deviationWarnings, ...safetyWarnings]
}

const practiceOnBuildSafety = ({ screen }: SentAnswers): AnsweredSuggestion[] =>
  (screen.tables[deviationsTable.key] ?? []).flatMap(({ key, cells }) => {
    if (cells.severity !== MINOR) {
      return []
    }

    const observation = cells.observation ?? ""
    const type = cells.type ?? ""

    const quote = /\bguard\b/i.test(observation)
      ? observation
      : /\bguard\b/i.test(type)
        ? type
        : ""

    return quote === ""
      ? []
      : [
          {
            kind: LOOKS_MORE_SERIOUS,
            mode: "note" as const,
            table: deviationsTable.key,
            row: key,
            secondRow: null,
            cells: [{ cell: "severity", value: null }],
            why: "This touches a guard, so check whether Minor is the right severity.",
            quote,
          },
        ]
  })

const buildSafetyAiCheck: ScreenAiCheck = {
  toolId: BUILD_SAFETY,
  tables: {
    [deviationsTable.key]: {
      sent: [
        "id",
        "part",
        "type",
        "observation",
        "cadSynced",
        "severity",
        "status",
      ],
      editable: [],
    },
    [safetyTable.key]: {
      sent: ["id", "item", "target", "measured", "method", "result"],
      editable: [],
    },
  },
  otherScreens: [
    {
      toolId: MASTER_BOM,
      tables: {
        [BOM_PARTS]: ["id", "name"],
      },
    },
  ],
  kinds: [DOES_NOT_MEET_TARGET, LOOKS_MORE_SERIOUS],
  // Only true of a check that passed.
  restsOn: { [DOES_NOT_MEET_TARGET]: { row: ["result"] } },
  refusedWords: REFUSED_WORDS,
  instructions: `Review the assembly deviations and safety checks. Write notes only; never propose cell changes. Never state that anything is safe.
- does_not_meet_target (on checks, cell measured): flag a safety or fit check whose Result is Pass when its Observed Measurement is outside its Acceptance Target.
- looks_more_serious (on deviations, cell severity): flag a Minor deviation that touches a guard, emergency stop, electrical wiring or enclosure, or a load-bearing part.
- For open_deviation warnings in <warnings>, advise updating the CAD and closing the deviation.`,
  sentText:
    "The assembly deviations and safety checks (without owners or photos) and Master BOM part names are sent to Anthropic, an AI service.",
  warnings: {
    find: buildSafetyWarnings,
  },
  practice: practiceOnBuildSafety,
  checkSuggestion(suggestion, { sent }) {
    if (suggestion.kind === DOES_NOT_MEET_TARGET) {
      if (
        suggestion.tableKey !== safetyTable.key ||
        suggestion.rowId === null ||
        !("measured" in suggestion.held)
      ) {
        return "drop"
      }

      const row = (sent.screen.tables[safetyTable.key] ?? []).find(
        ({ key }) => key === suggestion.rowId
      )

      return row?.cells.result === PASS ? "keep" : "drop"
    }

    if (suggestion.kind === LOOKS_MORE_SERIOUS) {
      if (
        suggestion.tableKey !== deviationsTable.key ||
        suggestion.rowId === null ||
        !("severity" in suggestion.held)
      ) {
        return "drop"
      }

      const row = (sent.screen.tables[deviationsTable.key] ?? []).find(
        ({ key }) => key === suggestion.rowId
      )

      return row?.cells.severity === MINOR ? "keep" : "drop"
    }

    return "drop"
  },
}

function testVsSpecWarnings({ values, around }: ScreenAnswers): ScreenWarning[] {
  const payload = withSpecifications(values, around)
  const rawTests = tableOf(payload, testsTable.key)

  const testWarnings: ScreenWarning[] = prototypeTestsOf(payload).flatMap(
    (test, index) => {
      if (test.result !== FAIL || test.id === "") {
        return []
      }

      const row = rawTests[index]

      const column =
        row?.measured !== undefined &&
        row?.measured !== null &&
        String(row.measured).trim() !== ""
          ? "measured"
          : "resultText"

      const isSafety = test.kind === "Safety"

      const warning: ScreenWarning = {
        kind: FAILED_TEST,
        place: {
          type: "rowCell",
          field: testsTable.key,
          rowId: test.id,
          column,
        },
        key: test.id,
        sentence: `${test.id} failed: ${test.found}, and the target is ${targetWords(test.target)}.`,
      }

      if (isSafety) {
        warning.noAiAdvice = true
        warning.advice = SAFETY_TEST_ADVICE
      }

      return [warning]
    }
  )

  const rawOrders = tableOf(payload, changeOrdersTable.key)

  const orders = changeOrdersOf({
    ...around.records,
    [TEST_VS_SPEC]: payload,
  })

  const orderWarnings: ScreenWarning[] = orders.flatMap((order, index) => {
    const rawRow = rawOrders[index]

    return order.id !== "" &&
      rawRow !== undefined &&
      isRowStarted(changeOrdersTable, rawRow) &&
      !order.isClosed
      ? [
          {
            kind: OPEN_CHANGE_ORDER,
            place: {
              type: "rowCell",
              field: changeOrdersTable.key,
              rowId: order.id,
              column: "status",
            },
            key: order.id,
            sentence: `${order.id} is open.`,
          },
        ]
      : []
  })

  return [...testWarnings, ...orderWarnings]
}

function testVsSpecAlsoSent({ values, around }: ScreenAnswers): AlsoSent {
  const payload = withSpecifications(values, around)
  const tests = prototypeTestsOf(payload)

  const orders = changeOrdersOf({
    ...around.records,
    [TEST_VS_SPEC]: payload,
  })

  return {
    results: [
      {
        title: testsTable.label,
        rows: tests.flatMap(({ id, target, found, result }) =>
          id === ""
            ? []
            : [
                {
                  heading: id,
                  entries: [
                    { label: "Target Limit", value: target },
                    { label: "Found", value: found || undefined },
                    { label: "Test Result", value: result },
                  ],
                },
              ]
        ),
      },
      {
        title: changeOrdersTable.label,
        rows: orders.flatMap(({ id, retest }) =>
          id === ""
            ? []
            : [
                {
                  heading: id,
                  entries: [{ label: "Re-Test Result", value: retest }],
                },
              ]
        ),
      },
    ],
  }
}

const testVsSpecAiCheck: ScreenAiCheck = {
  toolId: TEST_VS_SPEC,
  tables: {
    [testsTable.key]: {
      sent: [
        "id",
        "metric",
        "spec",
        "kind",
        "reference",
        "ran",
        "measured",
        "resultText",
        "meets",
        "observations",
      ],
      editable: [],
    },
    [changeOrdersTable.key]: {
      sent: [
        "id",
        "change",
        "category",
        "links",
        "cadRevB",
        "regression",
        "testedAgain",
        "status",
      ],
      editable: [],
    },
  },
  otherScreens: [
    {
      toolId: BUILD_SAFETY,
      tables: {
        [deviationsTable.key]: ["id", "type", "observation"],
        [safetyTable.key]: ["id", "item", "target", "measured", "method"],
      },
    },
  ],
  alsoSent: testVsSpecAlsoSent,
  kinds: [DOES_NOT_FIX_CAUSE],
  refusedWords: REFUSED_WORDS,
  instructions: `Review the prototype tests and change orders. Write notes only; never propose cell changes. Never state that anything is safe.
- does_not_fix_cause (on changeOrders, cell change): flag a change order linked to a test when its Root Cause & Corrective Modification does not address why that test failed.
- For failed_test warnings in <warnings>, advise investigating the physical cause of the failure before changing the design. For open_change_order warnings, advise completing the fix and re-test before closing.`,
  sentText:
    "The tests with targets and results, change orders (without owners or photos) and P6.2 deviations and safety checks are sent to Anthropic, an AI service.",
  warnings: {
    find: testVsSpecWarnings,
  },
  checkSuggestion(suggestion, { sent }) {
    if (
      suggestion.kind !== DOES_NOT_FIX_CAUSE ||
      suggestion.tableKey !== changeOrdersTable.key ||
      suggestion.rowId === null ||
      !("change" in suggestion.held)
    ) {
      return "drop"
    }

    const orderRow = (sent.screen.tables[changeOrdersTable.key] ?? []).find(
      ({ key }) => key === suggestion.rowId
    )

    if (!orderRow) {
      return "drop"
    }

    const testIds = new Set(
      (sent.screen.tables[testsTable.key] ?? []).map(({ key }) => key)
    )

    const links = picksOf(orderRow.cells.links)

    return links.some((id) => testIds.has(id)) ? "keep" : "drop"
  },
}

export const kinds02F = {
  [KIT_COSTS_MORE]: {
    name: "Costs more than its parts",
    fallback: "Ask for the price again, or bring the parts list up to date.",
    noteOnly: true,
  },
  [KIT_COSTS_LESS]: {
    name: "Costs less than its parts",
    fallback: "Check that every part of the kit is in the price.",
    noteOnly: true,
  },
  [OPEN_DEVIATION]: {
    name: "Open deviation",
    fallback: "Bring the CAD up to date, then close it.",
    noteOnly: true,
  },
  [FAILED_SAFETY_CHECK]: {
    name: "Failed safety check",
    fallback: "Keep the power off. Repair it and check it again.",
    noteOnly: true,
  },
  [FAILED_TEST]: {
    name: "Failed test",
    fallback: "Find the cause before you change the design. Then test again.",
    noteOnly: true,
  },
  [OPEN_CHANGE_ORDER]: {
    name: "Open change order",
    fallback: "Make the change, test again, then close it.",
    noteOnly: true,
  },
  [NOT_PART_IN_PARTS_LIST]: {
    name: "Not the part in the parts list",
    fallback: "The kit names something else than its parts.",
    noteOnly: true,
  },
  [DOES_NOT_MEET_TARGET]: {
    name: "Does not meet its target",
    fallback: "The measured value does not meet the target. Measure it again.",
    noteOnly: true,
  },
  [LOOKS_MORE_SERIOUS]: {
    name: "Looks more serious",
    fallback: "This touches safety or strength. Think again about the severity.",
    noteOnly: true,
  },
  [DOES_NOT_FIX_CAUSE]: {
    name: "Does not fix the cause",
    fallback: "This change does not deal with the failed test.",
    noteOnly: true,
  },
} as const satisfies Record<string, CheckKind>

export const aiCheck: WorkbookAiCheck = {
  kinds: kinds02F,
  screens: {
    [PROTO_KIT]: protoKitAiCheck,
    [BUILD_SAFETY]: buildSafetyAiCheck,
    [TEST_VS_SPEC]: testVsSpecAiCheck,
  },
}
