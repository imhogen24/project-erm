import { picksOf } from "@imhogen/engine/fields/multi-pick"

import type {
  CheckKind,
  ScreenAiCheck,
  ScreenAnswers,
  ScreenWarning,
  SentAnswers,
  WorkbookAiCheck,
} from "@/lib/ai-check"
import {
  isOnCell,
  namesWhole,
  NEVER_SAFE,
  otherRowsOf,
  sentRowOf,
  workedColumns,
} from "@/lib/ai-rule-parts"
import { hasSis } from "@/lib/control-limits"
import { EQUIPMENT } from "@/lib/equipment"
import { hazardsOf, hazopValues, isLeftOpen, isStillHigh } from "@/lib/hazop"
import { listedTags, tagOf } from "@/lib/instrument-tags"
import { instrumentPidValues } from "@/lib/instruments"
import {
  CONTROL_LIMITS,
  EQUIPMENT_SCHEDULE,
  HAZOP_MATRIX,
  INSTRUMENT_PID,
  SAFETY_CLOSURE,
} from "@/lib/tool-id"

import { HAZARDS, hazardsTable, SIS_LAYERS } from "./hazop-tables"
import { tagProblemsOf } from "./instrument-checks"
import {
  CHANNELS,
  channelsTable,
  INSTRUMENTS,
  instrumentsTable,
  SHEETS,
} from "./instrument-tables"
import { INTERLOCKS, VARIABLES } from "./tables"

// The AI helper of 03E: Instrument & P&ID (03E-P5.2) and HAZOP Risk Matrix (03E-P5.3).
// Pure functions: runs in the browser and on the server, never imports server/.

export const TAG_DOES_NOT_MATCH = "tag_does_not_match"

export const RISK_STILL_HIGH = "risk_still_too_high"

export const HAZARD_NOT_CLOSED = "hazard_not_closed"

export const NOT_TIGHT_ENOUGH = "not_tight_enough_for_washing"

export const TAG_LETTERS_DO_NOT_FIT = "tag_letters_do_not_fit"

export const CONTROL_IS_NO_SAFEGUARD = "control_is_no_safeguard"

export const DOES_NOT_STOP_CAUSE = "does_not_stop_cause"

const machinesRead = {
  toolId: EQUIPMENT_SCHEDULE,
  tables: { [EQUIPMENT]: ["id", "name"] },
}

function instrumentWarnings({
  values,
  around,
}: ScreenAnswers): ScreenWarning[] {
  const { problems } = tagProblemsOf({
    ...around.records,
    [INSTRUMENT_PID]: values,
  })

  return problems.map(({ key, problem, tags }) => ({
    kind: TAG_DOES_NOT_MATCH,
    place: { type: "table", field: INSTRUMENTS },
    key,
    sentence: problem,
    watchedCells: { tags: tags.join(", ") },
  }))
}

// What makes a number after a slash or comma a voltage or a size, and no second rating, such
// as IP65, 24 V. Any other word may follow a rating: IP65/54 rated.
const UNIT = `(?:${[
  "VDC|VAC|V|volts?|kVA|VA|mA|A|amps?|kW|W|watts?|Hz|ohms?|Ω",
  "mm|cm|m|inch(?:es)?|kg|Nm|N|rpm|m[³3]/h|l/min",
  "kPa|MPa|psi|mbar|barg|bara|bar",
  "°\\s*[CF]|deg\\s*[CF]|K|%",
  "s|min|months?|years?",
].join("|")})(?![\\p{L}\\p{N}])`

// The rest of a range that ends in a unit, after its first number: 20 to 28 VDC, 50/60 Hz.
const RANGE = `(?:[-–/]|to)\\s*\\d+(?:\\.\\d+)?\\s*${UNIT}`

// A second rating written short: dust 0 to 6, then water 0 to 9, as in IP65/54 or IP66/69K.
const SHORT = "[0-6X](?:9K|[\\dX])"

const RATINGS = new RegExp(
  `IP[\\s-]*[\\dX]{2}K?(?:\\s*[/,]\\s*${SHORT}(?![\\p{L}\\p{N}]|\\.\\d|\\s*(?:${UNIT}|${RANGE})))*`,
  "giu"
)

// The second digit of an IP rating is how well water is kept out. Of several ratings the
// lowest counts, also of one written short, such as IP65/54. An X stands for one that was
// not tested.
function waterDigitOf(rating: string): number | undefined {
  const ratings = rating.match(RATINGS) ?? []

  const digits = ratings.flatMap((each) =>
    [...each.matchAll(/[\dX]([\dX])/gi)].map(([, water]) => Number(water) || 0)
  )

  return digits.length === 0 ? undefined : Math.min(...digits)
}

const WASHED_FROM = 5

const instrumentsAiCheck: ScreenAiCheck = {
  toolId: INSTRUMENT_PID,
  tables: {
    [INSTRUMENTS]: {
      sent: [
        "id",
        "tag",
        "description",
        "machines",
        "measures",
        "range",
        "signal",
        "ioType",
        "ipRating",
        "plcSync",
      ],
      editable: [],
    },
    [SHEETS]: { sent: ["id", "title", "machines", "tags"], editable: [] },
    [CHANNELS]: {
      sent: ["type", "description", "module", "chosen", "ups"],
      editable: [],
    },
  },
  otherScreens: [
    machinesRead,
    {
      toolId: CONTROL_LIMITS,
      tables: {
        [VARIABLES]: ["id", "variable", "unit", "layer"],
        [INTERLOCKS]: ["id", "name", "condition", "action", "failSafe"],
      },
    },
    {
      toolId: HAZOP_MATRIX,
      tables: {
        [HAZARDS]: ["id", "deviation", "causeConsequence", "safeguard"],
      },
    },
    {
      toolId: SAFETY_CLOSURE,
      tables: { [SIS_LAYERS]: ["id", "requirement", "method"] },
    },
  ],
  alsoSent({ values, around }) {
    const worked = instrumentPidValues(values, around)

    return {
      results: [
        workedColumns(instrumentsTable, { values, worked }),
        workedColumns(channelsTable, { values, worked }, "type"),
      ],
    }
  },
  kinds: [NOT_TIGHT_ENOUGH, TAG_LETTERS_DO_NOT_FIT],
  refusedWords: NEVER_SAFE,
  instructions: `Review the instrument index of a new process line. Write notes only; never propose cell changes. Never state that anything is safe.
- ${NOT_TIGHT_ENOUGH} (on ${INSTRUMENTS}, cell ipRating): flag an instrument that sits where water is sprayed, on or beside a machine that is washed down, when the second digit of its IP rating is below ${WASHED_FROM}.
- ${TAG_LETTERS_DO_NOT_FIT} (on ${INSTRUMENTS}, cell tag): flag a tag whose first letter, as ISA-5.1 reads it, stands for another quantity than the instrument measures.
- For ${TAG_DOES_NOT_MATCH} warnings in <warnings>, say where each tag must be added or corrected.`,
  sentText:
    "The instruments, sheets and channels, without the drawings, the names of the machines, and the limits, interlocks, hazards and safety layers of P5, without owners and dates, are sent to Anthropic, an AI service.",
  warnings: { find: instrumentWarnings },
  checkSuggestion(suggestion, { sent }) {
    if (suggestion.kind === NOT_TIGHT_ENOUGH) {
      const water = waterDigitOf(
        sentRowOf(suggestion, sent)?.cells.ipRating ?? ""
      )

      return isOnCell(suggestion, INSTRUMENTS, "ipRating") &&
        water !== undefined &&
        water < WASHED_FROM
        ? "keep"
        : "drop"
    }

    return suggestion.kind === TAG_LETTERS_DO_NOT_FIT &&
      isOnCell(suggestion, INSTRUMENTS, "tag")
      ? "keep"
      : "drop"
  },
}

function hazopWarnings({ values }: ScreenAnswers): ScreenWarning[] {
  return hazardsOf(values).flatMap((hazard): ScreenWarning[] => {
    const { id, isComplete, resRisk } = hazard

    if (id === "" || !isComplete) {
      return []
    }

    if (isStillHigh(hazard)) {
      return [
        {
          kind: RISK_STILL_HIGH,
          place: {
            type: "rowCell",
            field: HAZARDS,
            rowId: id,
            column: "safeguard",
          },
          key: id,
          sentence: `${id} still has a risk of ${resRisk}. It must be 9 or less.`,
          // A wrong word could hurt somebody, so the app's own advice stands.
          noAiAdvice: true,
        },
      ]
    }

    return isLeftOpen(hazard)
      ? [
          {
            kind: HAZARD_NOT_CLOSED,
            place: {
              type: "rowCell",
              field: HAZARDS,
              rowId: id,
              column: "status",
            },
            key: id,
            sentence: `${id} is not closed.`,
          },
        ]
      : []
  })
}

// Whether a safeguard names something that works without the ordinary controls: a tag that
// measures a variable with a safety system, or an interlock with one.
function namesSafetySystem(safeguard: string, sent: SentAnswers): boolean {
  const withSis = (table: string) =>
    otherRowsOf(sent, CONTROL_LIMITS, table)
      .filter(({ cells }) => hasSis(cells))
      .map(({ key }) => key)

  const variables = new Set(withSis(VARIABLES))
  const named = new Set(listedTags(safeguard))

  return (
    withSis(INTERLOCKS).some((id) => namesWhole(safeguard, id)) ||
    otherRowsOf(sent, INSTRUMENT_PID, INSTRUMENTS).some(({ cells }) => {
      const tag = tagOf(cells.tag ?? "")

      return (
        tag !== undefined &&
        named.has(tag) &&
        picksOf(cells.measures).some((id) => variables.has(id))
      )
    })
  )
}

const hazopAiCheck: ScreenAiCheck = {
  toolId: HAZOP_MATRIX,
  tables: {
    [HAZARDS]: {
      sent: [
        "id",
        "node",
        "machines",
        "deviation",
        "causeConsequence",
        "initS",
        "initL",
        "safeguard",
        "resS",
        "resL",
        "status",
      ],
      editable: [],
    },
  },
  otherScreens: [
    machinesRead,
    {
      toolId: CONTROL_LIMITS,
      tables: {
        [VARIABLES]: ["id", "variable", "action", "layer"],
        [INTERLOCKS]: ["id", "name", "condition", "action", "layer"],
      },
    },
    {
      toolId: INSTRUMENT_PID,
      tables: { [INSTRUMENTS]: ["id", "tag", "description", "measures"] },
    },
  ],
  alsoSent: ({ values }) => ({
    results: [
      workedColumns(hazardsTable, { values, worked: hazopValues(values) }),
    ],
  }),
  kinds: [CONTROL_IS_NO_SAFEGUARD, DOES_NOT_STOP_CAUSE],
  refusedWords: NEVER_SAFE,
  instructions: `Review the hazard study (HAZOP) of a new process line. Write notes only; never propose cell changes, scores or a status. Never state that anything is safe or that a risk is low enough.
- ${CONTROL_IS_NO_SAFEGUARD} (on ${HAZARDS}, cell safeguard): flag a safeguard that is only an alarm, or the control loop that controls the same thing. BPCS is the ordinary control system. SIS is a separate safety system, which is a safeguard.
- ${DOES_NOT_STOP_CAUSE} (on ${HAZARDS}, cell safeguard): flag a safeguard that has nothing to do with the cause of its row.
- For ${HAZARD_NOT_CLOSED} warnings in <warnings>, say what to check on the P&ID before the row is closed.`,
  sentText:
    "The hazards with their risks, the names of the machines, and the limits, interlocks and instruments of P5, without owners, are sent to Anthropic, an AI service.",
  warnings: { find: hazopWarnings },
  checkSuggestion(suggestion, { sent }) {
    if (!isOnCell(suggestion, HAZARDS, "safeguard")) {
      return "drop"
    }

    return suggestion.kind === CONTROL_IS_NO_SAFEGUARD &&
      namesSafetySystem(
        sentRowOf(suggestion, sent)?.cells.safeguard ?? "",
        sent
      )
      ? "drop"
      : "keep"
  },
}

export const kinds03E = {
  [TAG_DOES_NOT_MATCH]: {
    name: "Tag that does not match",
    fallback: "Add the instrument, or correct the tag where it is written.",
    noteOnly: true,
  },
  [RISK_STILL_HIGH]: {
    name: "Risk still too high",
    fallback:
      "Add a safeguard that works without the control system, such as a relief valve, a guard or a trip.",
    noteOnly: true,
  },
  [HAZARD_NOT_CLOSED]: {
    name: "Hazard not closed",
    fallback: "Check that the safeguard is on the P&ID, then close it.",
    noteOnly: true,
  },
  [NOT_TIGHT_ENOUGH]: {
    name: "Not tight enough for washing",
    fallback: "Water is sprayed here. Use a rating that ends in 5 or more.",
    noteOnly: true,
  },
  [TAG_LETTERS_DO_NOT_FIT]: {
    name: "Tag letters do not fit",
    fallback: "The first letter does not stand for what this measures.",
    noteOnly: true,
  },
  [CONTROL_IS_NO_SAFEGUARD]: {
    name: "Control is no safeguard",
    fallback:
      "This fails together with the control. Name something that works without it.",
    noteOnly: true,
  },
  [DOES_NOT_STOP_CAUSE]: {
    name: "Does not stop this cause",
    fallback: "This does not act on the cause.",
    noteOnly: true,
  },
} as const satisfies Record<string, CheckKind>

export const aiCheck: WorkbookAiCheck = {
  kinds: kinds03E,
  screens: {
    [INSTRUMENT_PID]: instrumentsAiCheck,
    [HAZOP_MATRIX]: hazopAiCheck,
  },
}
