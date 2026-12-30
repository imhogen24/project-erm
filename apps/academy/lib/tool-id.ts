import type { Workbook } from "@/db/workbook-list"

// Three routes have a screen P1.1, and the engine refuses one ID twice. So a
// screen's ID is its workbook and its number, such as 02A-P1.1.
export const toolIdOf = <Of extends Workbook, Number extends string>(
  workbook: Of,
  number: Number
) => `${workbook}-${number}` as const

// The screen Defence slides of the last phase of each route. It has no number, so people
// only ever see its name.
export const SLIDES_NAME = "Defence slides"

export const slideScreens = [
  toolIdOf("02G", "SLIDES"),
  toolIdOf("03H", "SLIDES"),
  toolIdOf("04H", "SLIDES"),
] as const

export const isSlides = (toolId: string) =>
  slideScreens.some((each) => each === toolId)

// The ID as people see it, "P1.1", never the workbook.
export const shownToolId = (toolId: string) =>
  isSlides(toolId) ? SLIDES_NAME : toolId.replace(/^\d{2}[A-Z]?-/, "")

// "P1.1 Design Brief".
export const toolTitle = ({
  toolId,
  name,
}: {
  toolId: string
  name: string
}) => (isSlides(toolId) ? name : `${shownToolId(toolId)} ${name}`)

// The screens of 02A.
export const DESIGN_BRIEF = toolIdOf("02A", "P1.1")

export const LIFE_PHASE_ANALYSIS = toolIdOf("02A", "P1.2")

// The three screens of requirements, which the design specification picks from.
export const LIFE_PHASE_REQS = toolIdOf("02A", "P1.3")

export const SYSTEM_REQS = toolIdOf("02A", "P1.4")

export const ENV_REG_REQS = toolIdOf("02A", "P1.5")

export const MASTER_SPEC = toolIdOf("02A", "P1.6")

export const PLAN_AND_STRATEGY = toolIdOf("02A", "P2.1")

export const CYCLE_PLAN = toolIdOf("02A", "P2.2")

// The screens of 02B.
export const TRANSFORMATION = toolIdOf("02B", "P3a")

export const FUNCTION_STRUCTURE = toolIdOf("02B", "P3b")

export const MORPH_MATRIX = toolIdOf("02B", "P4.1")

export const CONCEPT_SYNTHESIS = toolIdOf("02B", "P4.2")

export const BELIEVE_AND_PUGH = toolIdOf("02B", "P4.3")

export const ORGANS = toolIdOf("02B", "P4.4-4.5")

// The screens of 02C.
export const CONSTR_REQS = toolIdOf("02C", "P5a.1-2")

export const MATH_GROUPS = toolIdOf("02C", "P5a.3-4")

export const PRELIM_LAYOUT = toolIdOf("02C", "P5a.5")

export const DEFINITIVE_SPEC = toolIdOf("02C", "P5b.1-2")

export const CAD_CLASH_DFMA = toolIdOf("02C", "S02.3.3")

// The screens of 02D.
export const VV_CHARTER = toolIdOf("02D", "P4.1")

export const MESH_PARITY = toolIdOf("02D", "P4.2")

export const FEA_RESULTS = toolIdOf("02D", "P4.3")

// The screens of 02E.
export const MASTER_BOM = toolIdOf("02E", "P6.1")

export const ASSY_TREE = toolIdOf("02E", "P6.2")

export const EDDMS_QA = toolIdOf("02E", "P6.3")

// The screens of 02F.
export const PROTO_KIT = toolIdOf("02F", "P6.1")

export const BUILD_SAFETY = toolIdOf("02F", "P6.2")

export const TEST_VS_SPEC = toolIdOf("02F", "P6.3")

// The screens of 02G.
export const PARITY_INDEX = toolIdOf("02G", "P7.1")

export const PORTFOLIO_LOCK = toolIdOf("02G", "P7.3")

// The screens of 03A.
export const SCOPE_AND_SIPOC = toolIdOf("03A", "P1.1")

export const GEMBA_AND_ISSUES = toolIdOf("03A", "P1.2")

export const PROCESS_SEQUENCE = toolIdOf("03A", "P1.3")

export const STAKEHOLDER_REVIEW = toolIdOf("03A", "P1.4")

// The screens of 03C.
export const DESIGN_BASIS = toolIdOf("03C", "P3.1")

// The screens of 03B.
export const CAPACITY_BASIS = toolIdOf("03B", "P2.1")

export const TIME_STUDY = toolIdOf("03B", "P2.2")

export const TAKT_AND_TOC = toolIdOf("03B", "P2.3")

export const CONSTRAINT_REPORT = toolIdOf("03B", "P2.4")

export const MASS_BALANCE = toolIdOf("03C", "P3.2")

export const ENERGY_BALANCE = toolIdOf("03C", "P3.3")

export const MEB_SUMMARY = toolIdOf("03C", "P3.4")

// The screens of 03D.
export const EQUIPMENT_SCHEDULE = toolIdOf("03D", "P4.1")

export const EQUIPMENT_DATASHEETS = toolIdOf("03D", "P4.2")

export const SITE_UTILITY_BALANCE = toolIdOf("03D", "P4.3")

export const UTILITY_INFRA_CIVIL = toolIdOf("03D", "P4.4")

// The screens of 03E.
export const CONTROL_LIMITS = toolIdOf("03E", "P5.1")

export const INSTRUMENT_PID = toolIdOf("03E", "P5.2")

export const HAZOP_MATRIX = toolIdOf("03E", "P5.3")

export const SAFETY_CLOSURE = toolIdOf("03E", "P5.4")

// The screens of 03F.
export const SPACE_SLP = toolIdOf("03F", "P6.1")

export const LAYOUT_TRADE_OFF = toolIdOf("03F", "P6.2")

export const DES_SIMULATION = toolIdOf("03F", "P6.3")

// The screens of 03G.
export const SCOPE_AND_TWI = toolIdOf("03G", "P7.1")

export const PARAMS_AND_SAFETY = toolIdOf("03G", "P7.2")

export const SOP_RELEASE = toolIdOf("03G", "P7.3")

// The screens of 03H.
export const TAG_PARITY = toolIdOf("03H", "P8.1")

export const VAULT_LOCK = toolIdOf("03H", "P8.3")

// The screens of 04A.
export const PROBLEM_FILTER = toolIdOf("04A", "P1.1")

export const STAKEHOLDER_CONTEXT = toolIdOf("04A", "P1.2")

export const RESEARCH_AIMS = toolIdOf("04A", "P1.3")

export const RESEARCH_BRIEF = toolIdOf("04A", "P1.4")

// The screens of 04B.
export const INVESTIGATION_PLAN = toolIdOf("04B", "P2.1")

export const SOURCE_LOG = toolIdOf("04B", "P2.2")

export const INSTRUMENT_LOG = toolIdOf("04B", "P2.3")

export const FIELD_LOG = toolIdOf("04B", "P2.4")

export const DATA_REPORT = toolIdOf("04B", "P2.5")

// The screens of 04C.
export const SEARCH_STRATEGY = toolIdOf("04C", "P3.1")

export const SOURCE_SCREENING = toolIdOf("04C", "P3.2")

export const EVIDENCE_AND_PRIOR_ART = toolIdOf("04C", "P3.3")

export const SYNTHESIS_AND_GAPS = toolIdOf("04C", "P3.4")

// The screens of 04D.
export const CRITERIA_AND_WEIGHTS = toolIdOf("04D", "P4.1")

export const TECH_REGISTRY = toolIdOf("04D", "P4.2")

export const NORMALIZED_MCDA = toolIdOf("04D", "P4.3")

export const SENSITIVITY_AND_GAPS = toolIdOf("04D", "P4.4")

// The screens of 04E.
export const REQS_AND_CONSTRAINTS = toolIdOf("04E", "P5.1")

export const SUBSYSTEMS_AND_TRL = toolIdOf("04E", "P5.2")

export const TRADE_STUDY_AND_SUPPLY = toolIdOf("04E", "P5.3")

export const RISK_AND_GO_NO_GO = toolIdOf("04E", "P5.4")

// The screens of 04F.
export const DOE_PLAN = toolIdOf("04F", "P6.1")

export const PRE_TEST = toolIdOf("04F", "P6.2")

export const RAW_TEST_DATA = toolIdOf("04F", "P6.3")

export const ANALYSIS_AND_NCR = toolIdOf("04F", "P6.4")

// The screens of 04G.
export const PROOF_AND_BOUNDARY = toolIdOf("04G", "P7.1")

export const RIG_AND_BOM = toolIdOf("04G", "P7.2")

export const PRE_TRIAL = toolIdOf("04G", "P7.3")

export const TRIAL_LOG = toolIdOf("04G", "P7.4")

export const POC_EVAL = toolIdOf("04G", "P7.5")

// The screens of 04H.
export const RESEARCH_PARITY = toolIdOf("04H", "P8.1")

export const RESEARCH_VAULT = toolIdOf("04H", "P8.3")
