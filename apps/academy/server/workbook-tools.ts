import type { Workbook } from "@/db/workbook-list"
import { env } from "@/env"
import { chaptersOf } from "@/lib/thesis"
import {
  ANALYSIS_AND_NCR,
  ASSY_TREE,
  EDDMS_QA,
  BELIEVE_AND_PUGH,
  BUILD_SAFETY,
  CAPACITY_BASIS,
  CAD_CLASH_DFMA,
  CONCEPT_SYNTHESIS,
  CONSTR_REQS,
  CONSTRAINT_REPORT,
  CRITERIA_AND_WEIGHTS,
  CONTROL_LIMITS,
  HAZOP_MATRIX,
  INSTRUMENT_PID,
  SAFETY_CLOSURE,
  SPACE_SLP,
  LAYOUT_TRADE_OFF,
  CYCLE_PLAN,
  DATA_REPORT,
  DEFINITIVE_SPEC,
  DES_SIMULATION,
  DESIGN_BASIS,
  DESIGN_BRIEF,
  DOE_PLAN,
  ENERGY_BALANCE,
  ENV_REG_REQS,
  EQUIPMENT_DATASHEETS,
  EQUIPMENT_SCHEDULE,
  EVIDENCE_AND_PRIOR_ART,
  SENSITIVITY_AND_GAPS,
  SITE_UTILITY_BALANCE,
  UTILITY_INFRA_CIVIL,
  VAULT_LOCK,
  FIELD_LOG,
  FEA_RESULTS,
  FUNCTION_STRUCTURE,
  GEMBA_AND_ISSUES,
  INSTRUMENT_LOG,
  INVESTIGATION_PLAN,
  LIFE_PHASE_ANALYSIS,
  LIFE_PHASE_REQS,
  MASS_BALANCE,
  MASTER_BOM,
  MASTER_SPEC,
  MATH_GROUPS,
  MEB_SUMMARY,
  MESH_PARITY,
  MORPH_MATRIX,
  NORMALIZED_MCDA,
  ORGANS,
  PARITY_INDEX,
  PORTFOLIO_LOCK,
  PLAN_AND_STRATEGY,
  PRELIM_LAYOUT,
  PROCESS_SEQUENCE,
  POC_EVAL,
  PRE_TEST,
  PRE_TRIAL,
  PROOF_AND_BOUNDARY,
  RIG_AND_BOM,
  TRIAL_LOG,
  PROTO_KIT,
  RAW_TEST_DATA,
  PROBLEM_FILTER,
  RESEARCH_AIMS,
  RESEARCH_BRIEF,
  RESEARCH_PARITY,
  RESEARCH_VAULT,
  REQS_AND_CONSTRAINTS,
  RISK_AND_GO_NO_GO,
  SEARCH_STRATEGY,
  SOURCE_LOG,
  SOURCE_SCREENING,
  STAKEHOLDER_CONTEXT,
  SCOPE_AND_SIPOC,
  SCOPE_AND_TWI,
  PARAMS_AND_SAFETY,
  SOP_RELEASE,
  STAKEHOLDER_REVIEW,
  SUBSYSTEMS_AND_TRL,
  SYNTHESIS_AND_GAPS,
  SYSTEM_REQS,
  TAG_PARITY,
  TAKT_AND_TOC,
  TEST_VS_SPEC,
  TECH_REGISTRY,
  TIME_STUDY,
  TRADE_STUDY_AND_SUPPLY,
  TRANSFORMATION,
  VV_CHARTER,
  toolIdOf,
} from "@/lib/tool-id"

type ToolIds = Partial<Record<Workbook, readonly string[]>>

// The chapters of a thesis (lib/thesis.ts).
const chapterIds = (workbook: Workbook) =>
  chaptersOf(workbook).map(({ toolId }) => toolId)

// The IDs of each finished workbook's screens, in the order the menu lists them.
// Who may do what with them (app-definition.ts) is made from this. A workbook is
// listed here only once all its screens are built: a team could submit a phase
// that misses some.
const built: ToolIds = {
  "02A": [
    DESIGN_BRIEF,
    LIFE_PHASE_ANALYSIS,
    LIFE_PHASE_REQS,
    SYSTEM_REQS,
    ENV_REG_REQS,
    MASTER_SPEC,
    PLAN_AND_STRATEGY,
    CYCLE_PLAN,
  ],
  "02B": [
    TRANSFORMATION,
    FUNCTION_STRUCTURE,
    MORPH_MATRIX,
    CONCEPT_SYNTHESIS,
    BELIEVE_AND_PUGH,
    ORGANS,
  ],
  "02C": [
    CONSTR_REQS,
    MATH_GROUPS,
    PRELIM_LAYOUT,
    DEFINITIVE_SPEC,
    CAD_CLASH_DFMA,
  ],
  "02D": [VV_CHARTER, MESH_PARITY, FEA_RESULTS],
  "02E": [MASTER_BOM, ASSY_TREE, EDDMS_QA],
  "02F": [PROTO_KIT, BUILD_SAFETY, TEST_VS_SPEC],
  "02G": [
    PARITY_INDEX,
    PORTFOLIO_LOCK,
    ...chapterIds("02G"),
    toolIdOf("02G", "SLIDES"),
  ],
  "03A": [
    SCOPE_AND_SIPOC,
    GEMBA_AND_ISSUES,
    PROCESS_SEQUENCE,
    STAKEHOLDER_REVIEW,
  ],
  "03B": [CAPACITY_BASIS, TIME_STUDY, TAKT_AND_TOC, CONSTRAINT_REPORT],
  "03C": [DESIGN_BASIS, MASS_BALANCE, ENERGY_BALANCE, MEB_SUMMARY],
  "03D": [
    EQUIPMENT_SCHEDULE,
    EQUIPMENT_DATASHEETS,
    SITE_UTILITY_BALANCE,
    UTILITY_INFRA_CIVIL,
  ],
  "03E": [CONTROL_LIMITS, INSTRUMENT_PID, HAZOP_MATRIX, SAFETY_CLOSURE],
  "03F": [SPACE_SLP, LAYOUT_TRADE_OFF, DES_SIMULATION],
  "03G": [SCOPE_AND_TWI, PARAMS_AND_SAFETY, SOP_RELEASE],
  "03H": [
    TAG_PARITY,
    VAULT_LOCK,
    ...chapterIds("03H"),
    toolIdOf("03H", "SLIDES"),
  ],
  "04A": [PROBLEM_FILTER, STAKEHOLDER_CONTEXT, RESEARCH_AIMS, RESEARCH_BRIEF],
  "04B": [
    INVESTIGATION_PLAN,
    SOURCE_LOG,
    INSTRUMENT_LOG,
    FIELD_LOG,
    DATA_REPORT,
  ],
  "04C": [
    SEARCH_STRATEGY,
    SOURCE_SCREENING,
    EVIDENCE_AND_PRIOR_ART,
    SYNTHESIS_AND_GAPS,
  ],
  "04D": [
    CRITERIA_AND_WEIGHTS,
    TECH_REGISTRY,
    NORMALIZED_MCDA,
    SENSITIVITY_AND_GAPS,
  ],
  "04E": [
    REQS_AND_CONSTRAINTS,
    SUBSYSTEMS_AND_TRL,
    TRADE_STUDY_AND_SUPPLY,
    RISK_AND_GO_NO_GO,
  ],
  "04F": [DOE_PLAN, PRE_TEST, RAW_TEST_DATA, ANALYSIS_AND_NCR],
  "04G": [PROOF_AND_BOUNDARY, RIG_AND_BOM, PRE_TRIAL, TRIAL_LOG, POC_EVAL],
  "04H": [
    RESEARCH_PARITY,
    RESEARCH_VAULT,
    ...chapterIds("04H"),
    toolIdOf("04H", "SLIDES"),
  ],
}

// In development and tests only: the screens of a workbook that still misses
// some. Finishing a workbook moves its screens to `built` and deletes its samples, here
// and in workbooks/<workbook>/samples.ts.
const unfinished: ToolIds = {}

const hasUnfinished = env.NODE_ENV !== "production"

// What an app started this way has of the finished workbooks and of those that still
// miss screens: both in development and tests, and only the finished ones in production.
// Every list with an `unfinished` part goes through one of the two.
export const inUse = <Item>(
  finished: readonly Item[],
  misses: readonly Item[]
): readonly Item[] => (hasUnfinished ? [...finished, ...misses] : finished)

export const inUseByWorkbook = <Of extends object>(
  finished: Of,
  misses: Of
): Of => (hasUnfinished ? { ...finished, ...misses } : finished)

export const workbookTools: ToolIds = inUseByWorkbook(built, unfinished)
