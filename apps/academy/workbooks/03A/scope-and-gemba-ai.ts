import type {
  CandidateSuggestion,
  CheckKind,
  FurtherCheckResult,
  ScreenAiCheck,
  SentAnswers,
} from "@/lib/ai-check"
import { GEMBA_AND_ISSUES, SCOPE_AND_SIPOC } from "@/lib/tool-id"

import {
  DESIGN_IN_SCOPE,
  isInPlace,
  WORDING_KINDS,
  wordingOn,
  type PlacesByKind,
} from "../scope-ai"

// AI-01 rules for P1.1 Scope & SIPOC and P1.2 Gemba & Issues Log: a scope that keeps new
// machines out, stages that hand over to each other, and findings from this floor.

export const BROKEN_HANDOVER = "broken_handover"

export const TEXTBOOK_WORDING = "textbook_wording"

export const scopeAndGembaKinds = {
  [BROKEN_HANDOVER]: {
    name: "Broken handover",
    fallback: "The next stage takes in something else. Check both rows.",
    noteOnly: true,
  },
  [TEXTBOOK_WORDING]: {
    name: "Textbook wording",
    fallback:
      "Write what was seen on this floor, with a time, a count or an amount.",
    noteOnly: true,
  },
} as const satisfies Record<string, CheckKind>

// The fixed row Excluded Areas. A machine belongs there.
const EXCLUDED_AREAS = "BND-04"

const SIPOC = "sipoc"

const scopePlaces: PlacesByKind = {
  ...wordingOn({
    boundaries: ["detail", "scopeNote"],
    [SIPOC]: ["supplier", "input", "stage", "output", "customer", "acceptance"],
  }),
  [DESIGN_IN_SCOPE]: { boundaries: ["detail", "scopeNote"] },
  [BROKEN_HANDOVER]: { [SIPOC]: ["supplier", "input", "stage"] },
}

const inOneLine = (text: string) =>
  text.trim().replace(/\s+/g, " ").toLowerCase()

// The row that takes in, with the one just before it as its second row and a quote from
// what that one hands over, or to whom.
function isHandover(
  { rowId, secondRowId, quote }: CandidateSuggestion,
  { screen }: SentAnswers
): boolean {
  const stages = screen.tables[SIPOC] ?? []
  const before = stages[stages.findIndex(({ key }) => key === rowId) - 1]

  return (
    before !== undefined &&
    before.key === secondRowId &&
    [before.cells.output, before.cells.customer].some((held) =>
      inOneLine(held ?? "").includes(inOneLine(quote))
    )
  )
}

function checkScope(
  suggestion: CandidateSuggestion,
  { sent }: { sent: SentAnswers }
): FurtherCheckResult {
  const { kind, rowId } = suggestion

  if (
    !isInPlace(scopePlaces, suggestion) ||
    (kind === DESIGN_IN_SCOPE && rowId === EXCLUDED_AREAS) ||
    (kind === BROKEN_HANDOVER && !isHandover(suggestion, sent))
  ) {
    return "drop"
  }

  return "keep"
}

export const scopeAiCheck: ScreenAiCheck = {
  toolId: SCOPE_AND_SIPOC,
  tables: {
    // Never who verified it.
    boundaries: {
      sent: ["id", "parameter", "detail", "scopeNote"],
      editable: ["detail"],
    },
    [SIPOC]: {
      sent: [
        "id",
        "supplier",
        "input",
        "stage",
        "output",
        "customer",
        "acceptance",
      ],
      editable: [],
    },
  },
  restsOn: {
    [BROKEN_HANDOVER]: {
      row: ["input", "stage"],
      second: ["output", "customer"],
    },
  },
  kinds: [...WORDING_KINDS, DESIGN_IN_SCOPE, BROKEN_HANDOVER],
  instructions: `Check the scope of a project that improves a process that already runs, and its SIPOC table, whose rows are the stages in the order of the process:
- vague_word: unmeasurable words such as strong, fast, cheap, efficient.
- missing_number: something measurable without a value or a range.
- missing_unit: a number without its unit.
- ${DESIGN_IN_SCOPE} (on boundaries, cell detail or scopeNote, never on ${EXCLUDED_AREAS}): the team plans to design a machine or a whole plant inside this project. Do not flag a text that leaves such a design out or sends it to another project.
- ${BROKEN_HANDOVER} (on sipoc): the output of one stage is not what the next one takes in, or its customer is not the next stage. Set row to the stage that takes in, secondRow to the stage just before it, cells to input (or stage, where the customer is wrong), and quote the output or the customer of the stage before. The same material in other words is no broken handover.

You may propose a change only for detail of a boundary. Everything else is a note.`,
  sentText:
    "The boundaries and the SIPOC stages of this screen are sent to Anthropic, an AI service. The stakeholders and who verified a boundary are not.",
  checkSuggestion: checkScope,
}

const gembaPlaces: PlacesByKind = {
  ...wordingOn({
    observations: ["stage", "finding", "evidence"],
    issues: ["stage", "condition", "impact", "frequency", "rootCause"],
  }),
  [TEXTBOOK_WORDING]: { observations: ["finding"], issues: ["impact"] },
}

export const gembaAiCheck: ScreenAiCheck = {
  toolId: GEMBA_AND_ISSUES,
  otherScreens: [
    { toolId: SCOPE_AND_SIPOC, tables: { [SIPOC]: ["id", "stage"] } },
  ],
  // Only the team knows what it saw, so nothing here can be changed. Never the witness.
  tables: {
    observations: {
      sent: ["id", "stage", "method", "finding", "evidence"],
      editable: [],
    },
    issues: {
      sent: ["id", "stage", "condition", "impact", "frequency", "rootCause"],
      editable: [],
    },
  },
  kinds: [...WORDING_KINDS, TEXTBOOK_WORDING],
  instructions: `Check what a team wrote down on a real workshop floor. The stages of the process are in <context>. Write notes only: nobody but the team knows what it saw, so never propose a finding, a number or any other value.
- vague_word: unmeasurable words such as often, slow, a lot.
- missing_number: something that can be counted or timed, without its number.
- missing_unit: a number without its unit.
- ${TEXTBOOK_WORDING} (on observations, cell finding, or issues, cell impact): it says what should be, or what holds in any workshop, and nothing that was seen, counted or timed on this floor.`,
  sentText:
    "The observations and issues of this screen and the stages of Scope & SIPOC are sent to Anthropic, an AI service. The witnesses are not.",
  checkSuggestion: (suggestion) =>
    isInPlace(gembaPlaces, suggestion) ? "keep" : "drop",
}
