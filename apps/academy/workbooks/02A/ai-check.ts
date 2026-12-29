import { picksOf } from "@imhogen/engine/fields/multi-pick"

import type { AppFinding, SentAnswers, WorkbookAiCheck } from "@/lib/ai-check"
import { namedProblem } from "@/lib/named-problem"
import {
  DESIGN_BRIEF,
  ENV_REG_REQS,
  LIFE_PHASE_REQS,
  MASTER_SPEC,
  SYSTEM_REQS,
} from "@/lib/tool-id"

import { briefTexts } from "./fixed-rows"

const requirementScreens = [LIFE_PHASE_REQS, SYSTEM_REQS, ENV_REG_REQS] as const

const systemCoverages: readonly {
  name: string
  matches: readonly string[]
}[] = [
  { name: "Material", matches: ["Material Input", "Material Output"] },
  { name: "Energy", matches: ["Energy Input", "Energy Output"] },
  {
    name: "Information",
    matches: ["Information Input", "Information Output"],
  },
  { name: "Living", matches: ["Living Input", "Living Output"] },
  { name: "HuS", matches: ["Operator (HuS)"] },
  { name: "TS", matches: ["Operator (TS)"] },
  { name: "AEnv", matches: ["Operator (AEnv)"] },
  { name: "IS", matches: ["Operator (IS)"] },
  { name: "MgtS", matches: ["Operator (MgtS)"] },
]

function systemReqFindings(sent: SentAnswers): AppFinding[] {
  const rows = (sent.screen.tables.requirements ?? []).filter(
    (row) => (row.cells.statement ?? "").trim() !== ""
  )

  const elements = new Set(
    rows.map((row) => (row.cells.systemElement ?? "").trim())
  )

  const missing = systemCoverages.flatMap(({ name, matches }) =>
    matches.some((option) => elements.has(option)) ? [] : [name]
  )

  const problem = namedProblem("No requirement for", missing).problem

  return problem
    ? [
        {
          kind: "not_covered",
          tableKey: "requirements",
          findingKey: "uncovered_elements",
          named: missing,
          reason: problem,
        },
      ]
    : []
}

function masterSpecFindings(sent: SentAnswers): AppFinding[] {
  const specs = (sent.screen.tables.specifications ?? []).filter(
    (row) => (row.cells.parameter ?? "").trim() !== ""
  )

  const traced = new Set(specs.flatMap((row) => picksOf(row.cells.sources)))

  const untraced = requirementScreens.flatMap((toolId) =>
    (sent.otherScreens[toolId]?.tables.requirements ?? []).flatMap((row) =>
      (row.cells.statement ?? "").trim() !== "" && !traced.has(row.key)
        ? [row.key]
        : []
    )
  )

  const noSource = specs.flatMap((row) =>
    picksOf(row.cells.sources).length === 0 ? [row.key] : []
  )

  const findings: AppFinding[] = []

  if (untraced.length > 0) {
    const label =
      untraced.length === 1
        ? "No specification comes from 1 requirement"
        : `No specification comes from ${untraced.length} requirements`

    findings.push({
      kind: "not_traced",
      tableKey: "specifications",
      findingKey: "untraced_requirements",
      named: untraced,
      reason: namedProblem(label, untraced).problem!,
    })
  }

  if (noSource.length > 0) {
    findings.push({
      kind: "not_traced",
      tableKey: "specifications",
      findingKey: "missing_source",
      named: noSource,
      reason: namedProblem("No source", noSource).problem!,
    })
  }

  return findings
}

const onlyThisScreen = "This screen is sent to Anthropic, an AI service."

const requirementInstructions = `Check each requirement row for:
- vague_word: unmeasurable words such as strong, fast, cheap, uniform, suitable, easy.
- missing_number: a measurable need without a value or range.
- missing_unit: a number without a unit, or a unit that does not fit what is measured.
- solution_not_problem: a specific device, mechanism or material named where the need belongs. Do not flag a material or device that safety, hygiene or a standard demands.

You may propose a change only for the statement cell. Never propose changes to id, lifePhase, systemElement, domain, priority or rationale.`

export const aiCheck: WorkbookAiCheck = {
  kinds: {
    not_traced: {
      name: "Not traced",
      fallback: "Link each requirement and specification to its source.",
      noteOnly: true,
    },
    not_covered: {
      name: "Not covered",
      fallback: "Add requirements for every operand and operator.",
      noteOnly: true,
    },
  },
  screens: {
    [DESIGN_BRIEF]: {
      toolId: DESIGN_BRIEF,
      sentText: onlyThisScreen,
      fields: {
        sent: briefTexts.map(({ key }) => key),
        editable: [
          "problemStatement",
          "gapIdentified",
          "primaryObjective",
          "secondaryObjectives",
          "successCriteria",
        ],
      },
      kinds: ["vague_word", "missing_number", "solution_not_problem"],
      instructions: `Check the seven Design Brief texts for:
- vague_word: unmeasurable words such as strong, fast, cheap, uniform, suitable.
- missing_number: a measurable objective or criterion without a value or range.
- solution_not_problem: a device or material named where the problem or need belongs. Do not flag a material or device that safety, hygiene or a standard demands.

You may propose a change only for problemStatement, gapIdentified, primaryObjective, secondaryObjectives and successCriteria. For backgroundContext and currentSolutions, write a note only.`,
    },
    [LIFE_PHASE_REQS]: {
      toolId: LIFE_PHASE_REQS,
      sentText: onlyThisScreen,
      tables: {
        requirements: {
          sent: ["id", "lifePhase", "statement", "priority", "rationale"],
          editable: ["statement"],
        },
      },
      kinds: [
        "vague_word",
        "missing_number",
        "missing_unit",
        "solution_not_problem",
      ],
      instructions: requirementInstructions,
    },
    [SYSTEM_REQS]: {
      toolId: SYSTEM_REQS,
      sentText: onlyThisScreen,
      tables: {
        requirements: {
          sent: ["id", "systemElement", "statement", "priority", "rationale"],
          editable: ["statement"],
        },
      },
      kinds: [
        "vague_word",
        "missing_number",
        "missing_unit",
        "solution_not_problem",
      ],
      instructions: requirementInstructions,
      appFindings: systemReqFindings,
    },
    [ENV_REG_REQS]: {
      toolId: ENV_REG_REQS,
      sentText: onlyThisScreen,
      tables: {
        requirements: {
          sent: ["id", "domain", "statement", "priority", "rationale"],
          editable: ["statement"],
        },
      },
      kinds: [
        "vague_word",
        "missing_number",
        "missing_unit",
        "solution_not_problem",
      ],
      instructions: requirementInstructions,
    },
    [MASTER_SPEC]: {
      toolId: MASTER_SPEC,
      sentText:
        "This screen, Life Phase Reqs, System Reqs and Env & Reg Reqs are sent to Anthropic, an AI service.",
      otherScreens: requirementScreens.map((toolId) => ({
        toolId,
        tables: { requirements: ["id", "statement"] },
      })),
      tables: {
        specifications: {
          sent: [
            "id",
            "property",
            "parameter",
            "priority",
            "comparison",
            "target",
            "upTo",
            "targetText",
            "unit",
            "method",
            "sources",
          ],
          editable: ["parameter", "targetText", "unit", "method", "sources"],
          unitColumns: ["unit"],
          rowLinks: {
            sources: requirementScreens.map((toolId) => ({
              toolId,
              table: "requirements",
              multiple: true,
            })),
          },
        },
      },
      kinds: [
        "vague_word",
        "missing_number",
        "missing_unit",
        "missing_tolerance",
        "does_not_fit_source",
      ],
      instructions: `Check each row of the Master Design Specification against the requirements in context:
- vague_word: unmeasurable words in parameter, targetText or method.
- missing_number: something measurable without a numeric target or range.
- missing_unit: an empty unit, a number without a unit, or a unit that does not fit what is measured. If the unit is stated in the linked requirement, propose it as a change for unit.
- missing_tolerance: comparison is Exactly and the target is a measured physical quantity that no real part can hit exactly. Always write a note, never change comparison or target.
- does_not_fit_source: the requirement ID in sources is about something else or states a different target. If another requirement in context matches this specification, propose its ID as a change for sources.

You may propose a change only for parameter, targetText, unit, method and sources. Never change id, property, priority, comparison, target or upTo.`,
      appFindings: masterSpecFindings,
    },
  },
}
