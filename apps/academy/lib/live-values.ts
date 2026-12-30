import type { JsonObject } from "@imhogen/engine/db/schema"
import type { FieldError } from "@imhogen/engine/records/validate"

import { assyTreeProblems, assyTreeValues } from "@/lib/assembly-tree"
import { buildSafetyProblems, buildSafetyValues } from "@/lib/build-safety"
import { testAndOrderProblems, testAndOrderValues } from "@/lib/change-orders"
import { drawingQaProblems, drawingQaValues } from "@/lib/drawing-qa"
import { masterBomProblems, masterBomValues } from "@/lib/parts-list"
import {
  parityApprovedScreens,
  parityProblems,
  parityStanding,
  parityValues,
} from "@/lib/parity-index"
import { lockProblems, lockStanding, lockValues } from "@/lib/portfolio-lock"
import { protoKitProblems, protoKitValues } from "@/lib/proto-kit"
import {
  choiceProblems,
  choiceValues,
  synthesisProblems,
  synthesisValues,
  winnerValues,
} from "@/lib/concept-choice"
import {
  functionProblems,
  functionValues,
  matrixProblems,
  matrixValues,
  organValues,
  transformationProblems,
} from "@/lib/concept-work"
import {
  basisProblems,
  basisTotals,
  studyProblems,
  studyTotals,
} from "@/lib/capacity-screens"
import { constraintTotals } from "@/lib/constraint-summary"
import {
  controlLimitsProblems,
  controlLimitsValues,
} from "@/lib/control-limits"
import { hazopProblems, hazopValues } from "@/lib/hazop"
import { instrumentPidProblems, instrumentPidValues } from "@/lib/instruments"
import { safetyClosureValues } from "@/lib/safety-summary"
import {
  researchParityApprovedScreens,
  researchParityProblems,
  researchParityStanding,
  researchParityValues,
} from "@/lib/research-parity"
import {
  researchVaultApprovedScreens,
  researchVaultProblems,
  researchVaultStanding,
  researchVaultValues,
} from "@/lib/research-vault"
import {
  tagParityApprovedScreens,
  tagParityProblems,
  tagParityStanding,
  tagParityValues,
} from "@/lib/tag-parity"
import { vaultProblems, vaultStanding, vaultValues } from "@/lib/vault-lock"
import {
  constraintProblems,
  taktProblems,
  taktTotals,
} from "@/lib/toc-analysis"
import { cadDfmaProblems, cadDfmaValues } from "@/lib/cad-dfma"
import { chapterProblems } from "@/lib/chapter-problems"
import type { CustomMachine } from "@/lib/custom-machines"
import type { HandoffsNow } from "@/lib/handoff-status"
import { mathProblems, mathValues } from "@/lib/calculations"
import { planTotals, weekProblems } from "@/lib/cycle-plan"
import {
  definitiveSpecProblems,
  definitiveSpecValues,
} from "@/lib/definitive-spec"
import {
  simulationProblems,
  simulationValues,
  type ApprovedFigures,
} from "@/lib/des-simulation"
import { designBasisProblems, designBasisTotals } from "@/lib/design-basis"
import {
  energyBalanceProblems,
  energyBalanceValues,
} from "@/lib/energy-balance"
import { loadProblems, requirementAndLoadValues } from "@/lib/design-loads"
import { layoutProblems, layoutValues } from "@/lib/layout-trade-off"
import { massBalanceProblems, massBalanceValues } from "@/lib/mass-balance"
import { mebSummaryValues } from "@/lib/meb-summary"
import {
  datasheetProblems,
  datasheetValues,
  scheduleProblems,
  scheduleValues,
} from "@/lib/equipment"
import {
  utilityBalanceProblems,
  utilityBalanceValues,
  utilityInfraProblems,
  utilityInfraValues,
} from "@/lib/utility-balance"
import type { GateWork } from "@/lib/gate"
import { meshParityProblems, meshParityValues } from "@/lib/mesh-parity"
import { prelimLayoutProblems, prelimLayoutValues } from "@/lib/prelim-layout"
import { gembaTotals, scopeTotals } from "@/lib/process-map"
import { reviewTotals } from "@/lib/process-review"
import { stepProblems, stepTotals } from "@/lib/process-steps"
import { startingLimits } from "@/lib/project-limits"
import {
  charterProblems,
  charterValues,
  resultProblems,
  resultValues,
} from "@/lib/simulation"
import type { ApprovedBalance } from "@/lib/motor-power"
import { slideProblems } from "@/lib/slides"
import { spaceProblems, spaceValues } from "@/lib/space-slp"
import { releaseProblems, releaseValues } from "@/lib/sop-release"
import { scopeProblems, scopeValues } from "@/lib/work-instructions"
import { settingsProblems, settingsValues } from "@/lib/work-settings"
import {
  requirementTotals,
  specificationProblems,
  specificationTotals,
} from "@/lib/spec-totals"
import { briefProblems, briefValues } from "@/workbooks/04A/brief"
import { inquiryValues } from "@/workbooks/04A/inquiry"
import type { Offered } from "@/lib/offered-work"
import { allChapters } from "@/lib/thesis"
import {
  instrumentProblems,
  instrumentValues,
} from "@/workbooks/04B/instrument-table"
import {
  parameterProblems,
  parameterValues,
} from "@/workbooks/04B/parameter-table"
import { planValues } from "@/workbooks/04B/plan-tables"
import { readingProblems, readingValues } from "@/workbooks/04B/reading-table"
import { sourceValues } from "@/workbooks/04B/source-tables"
import { summaryValues } from "@/workbooks/04B/phase-summary"
import { evidenceValues } from "@/workbooks/04C/evidence-tables"
import {
  screeningProblems,
  screeningValues,
  searchValues,
} from "@/workbooks/04C/record-counts"
import { searchProblems } from "@/workbooks/04C/search-tables"
import { synthesisValues as literatureSynthesisValues } from "@/workbooks/04C/synthesis-tables"
import {
  criteriaProblems,
  criteriaValues,
  registryValues,
} from "@/workbooks/04D/benchmark"
import { mcdaValues } from "@/workbooks/04D/mcda"
import {
  scenarioProblems,
  sensitivityValues,
} from "@/workbooks/04D/sensitivity"
import { wrongOptions } from "@/workbooks/04D/tables"
import { tradeoffProblems } from "@/workbooks/04D/tradeoff-table"
import {
  requirementValues,
  subsystemValues,
  tradeValues,
} from "@/workbooks/04E/feasibility"
import { approachProblems } from "@/workbooks/04E/requirement-tables"
import { riskProblems } from "@/workbooks/04E/risk-tables"
import { subsystemProblems } from "@/workbooks/04E/subsystem-tables"
import { tradeProblems } from "@/workbooks/04E/trade-tables"
import { riskAndDecisionValues } from "@/workbooks/04E/verdict-points"
import { analysisValues } from "@/workbooks/04F/analysis-values"
import { doePlanProblems, doePlanValues } from "@/workbooks/04F/doe-values"
import { analysisProblems } from "@/workbooks/04F/ncr-table"
import { preTestProblems, preTestValues } from "@/workbooks/04F/pre-test-values"
import { rawDataProblems, rawDataValues } from "@/workbooks/04F/raw-data-values"
import { evalValues } from "@/workbooks/04G/eval-summary"
import { evalProblems } from "@/workbooks/04G/eval-values"
import {
  preTrialProblems,
  preTrialValues,
} from "@/workbooks/04G/pre-trial-values"
import { proofProblems, proofValues } from "@/workbooks/04G/proof-values"
import { rigProblems, rigValues } from "@/workbooks/04G/rig-values"
import { trialProblems, trialValues } from "@/workbooks/04G/trial-values"
import { contextTotals, problemTotals } from "@/workbooks/04A/tables"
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
  CRITERIA_AND_WEIGHTS,
  CONSTRAINT_REPORT,
  CONTROL_LIMITS,
  CYCLE_PLAN,
  DEFINITIVE_SPEC,
  DES_SIMULATION,
  SCOPE_AND_TWI,
  PARAMS_AND_SAFETY,
  SOP_RELEASE,
  DESIGN_BASIS,
  DOE_PLAN,
  ENERGY_BALANCE,
  ENV_REG_REQS,
  EQUIPMENT_DATASHEETS,
  EQUIPMENT_SCHEDULE,
  EVIDENCE_AND_PRIOR_ART,
  SITE_UTILITY_BALANCE,
  slideScreens,
  UTILITY_INFRA_CIVIL,
  FEA_RESULTS,
  FUNCTION_STRUCTURE,
  GEMBA_AND_ISSUES,
  HAZOP_MATRIX,
  DATA_REPORT,
  FIELD_LOG,
  INSTRUMENT_LOG,
  INSTRUMENT_PID,
  INVESTIGATION_PLAN,
  LAYOUT_TRADE_OFF,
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
  POC_EVAL,
  PRELIM_LAYOUT,
  PROCESS_SEQUENCE,
  PRE_TEST,
  PRE_TRIAL,
  PROOF_AND_BOUNDARY,
  RIG_AND_BOM,
  TRIAL_LOG,
  PROTO_KIT,
  RAW_TEST_DATA,
  SCOPE_AND_SIPOC,
  PROBLEM_FILTER,
  RESEARCH_AIMS,
  RESEARCH_BRIEF,
  RESEARCH_PARITY,
  RESEARCH_VAULT,
  REQS_AND_CONSTRAINTS,
  RISK_AND_GO_NO_GO,
  SAFETY_CLOSURE,
  SEARCH_STRATEGY,
  SENSITIVITY_AND_GAPS,
  SOURCE_LOG,
  SOURCE_SCREENING,
  SPACE_SLP,
  STAKEHOLDER_CONTEXT,
  STAKEHOLDER_REVIEW,
  SUBSYSTEMS_AND_TRL,
  SYNTHESIS_AND_GAPS,
  SYSTEM_REQS,
  TAG_PARITY,
  VAULT_LOCK,
  TAKT_AND_TOC,
  TEST_VS_SPEC,
  PARITY_INDEX,
  PORTFOLIO_LOCK,
  TECH_REGISTRY,
  TIME_STUDY,
  TRADE_STUDY_AND_SUPPLY,
  TRANSFORMATION,
  VV_CHARTER,
} from "@/lib/tool-id"

// What Academy works out of a screen beyond its tables' own cells, as it is
// typed. The stage that builds a screen with sums or rules of its own adds it.

// What a screen's sums read beside its own answers: the project's limits, and the
// answers of the screens it names in `reads`. The server gives them with the screen
// (server/phases/around-screen.ts): as they are now, or as an approved phase or an
// earlier version kept them.
export type Around = GateWork & {
  // The concept a later phase goes on with, "-" for none yet. Only for a screen with
  // `winnerLine`.
  winner?: string
  // What the machines of a new line must be sized for, "-" while the line is not
  // approved. Only for a screen with `peakLine`.
  peak?: string
  // The approved streams and unit energies behind it, which the AI helper of P4.1 reads.
  // Left out while the line is not approved, and in an earlier version.
  balance?: ApprovedBalance
  // The numbers of the approved earlier phases that a simulation is compared on. Only for
  // a screen with `approvedFigures`, and never in an earlier version of it.
  approved?: ApprovedFigures
  // What became of each custom machine, as that is today. Only for a screen with
  // `customMachines`.
  customMachines?: readonly CustomMachine[]
  // What became of each handoff of a research project, as that is today. Only for a
  // screen with `handoffs`.
  handoffs?: HandoffsNow
} & {
  // The approved work a chapter of the thesis may pick. Left out where nobody read it,
  // and then nothing is said about its picks.
  offered?: Offered
}

const nothingAround: Around = { limits: startingLimits, records: {} }

type Work = {
  // The totals under a table, and a table's rows with the cells the app fills in.
  totals?: (values: JsonObject, around: Around) => JsonObject
  problems?: (values: JsonObject, around: Around) => FieldError[]
  // The other screens it reads, by their IDs. One of an earlier phase gives its answers as
  // they are now, and an earlier version of this screen does not get them. A screen that names
  // itself gets its answers as they were saved, with what it copies from an earlier
  // phase and never shows.
  reads?: readonly string[]
  // Earlier screens this screen reads from their approved version in force, never from
  // a draft. Only for screens of a last phase. An empty list still gives the phases of
  // the route, and whether the project is finished.
  readsApproved?: readonly string[]
  // The totals that only say where the project stands, not what its approved work holds.
  // A signature on the last phase does not end when just these change.
  standing?: readonly string[]
  // The key of its line with the winning concept. It is read from the approved second
  // phase as that is now, so an earlier version of the screen leaves the line out.
  winnerLine?: string
  // The same for its line with the peak case of the approved line.
  peakLine?: string
  // Whether it shows the approved figures of the earlier phases, as those are now.
  approvedFigures?: true
  // Whether it shows the project's custom machines.
  customMachines?: true
  // Whether it shows what became of the project's handoffs.
  handoffs?: true
}

const works = new Map<string, Work>([
  [LIFE_PHASE_REQS, { totals: requirementTotals }],
  [SYSTEM_REQS, { totals: requirementTotals }],
  [ENV_REG_REQS, { totals: requirementTotals }],
  [
    MASTER_SPEC,
    { totals: specificationTotals, problems: specificationProblems },
  ],
  [CYCLE_PLAN, { totals: planTotals, problems: weekProblems }],
  [TRANSFORMATION, { problems: transformationProblems }],
  [FUNCTION_STRUCTURE, { totals: functionValues, problems: functionProblems }],
  [MORPH_MATRIX, { totals: matrixValues, problems: matrixProblems }],
  [
    CONCEPT_SYNTHESIS,
    {
      totals: synthesisValues,
      problems: synthesisProblems,
      reads: [MORPH_MATRIX],
    },
  ],
  [
    BELIEVE_AND_PUGH,
    {
      totals: choiceValues,
      problems: choiceProblems,
      reads: [CONCEPT_SYNTHESIS],
    },
  ],
  [
    ORGANS,
    {
      totals: (values, around) => ({
        ...winnerValues(values, around),
        ...organValues(values),
      }),
      reads: [CONCEPT_SYNTHESIS, BELIEVE_AND_PUGH],
    },
  ],
  [
    CONSTR_REQS,
    {
      totals: requirementAndLoadValues,
      problems: loadProblems,
      winnerLine: "winningConcept",
    },
  ],
  [
    MATH_GROUPS,
    { totals: mathValues, problems: mathProblems, reads: [CONSTR_REQS] },
  ],
  [
    PRELIM_LAYOUT,
    { totals: prelimLayoutValues, problems: prelimLayoutProblems },
  ],
  [
    DEFINITIVE_SPEC,
    {
      totals: definitiveSpecValues,
      problems: definitiveSpecProblems,
      reads: [MATH_GROUPS, CAD_CLASH_DFMA],
    },
  ],
  [
    CAD_CLASH_DFMA,
    {
      totals: cadDfmaValues,
      problems: cadDfmaProblems,
      reads: [PRELIM_LAYOUT],
    },
  ],
  [
    VV_CHARTER,
    {
      totals: charterValues,
      problems: charterProblems,
      reads: [CONSTR_REQS],
    },
  ],
  [
    MESH_PARITY,
    {
      totals: meshParityValues,
      problems: (values) => meshParityProblems(values),
      reads: [VV_CHARTER],
    },
  ],
  [
    FEA_RESULTS,
    { totals: resultValues, problems: resultProblems, reads: [VV_CHARTER] },
  ],
  [
    MASTER_BOM,
    {
      totals: masterBomValues,
      problems: masterBomProblems,
      // Itself, for the hotspots it holds and never shows.
      reads: [MASTER_BOM],
    },
  ],
  [
    ASSY_TREE,
    {
      totals: assyTreeValues,
      problems: assyTreeProblems,
      reads: [MASTER_BOM],
    },
  ],
  [EDDMS_QA, { totals: drawingQaValues, problems: drawingQaProblems }],
  [
    PROTO_KIT,
    {
      totals: protoKitValues,
      problems: protoKitProblems,
      reads: [MASTER_BOM],
    },
  ],
  [
    BUILD_SAFETY,
    {
      totals: buildSafetyValues,
      problems: buildSafetyProblems,
      reads: [PROTO_KIT],
    },
  ],
  [
    TEST_VS_SPEC,
    {
      totals: testAndOrderValues,
      problems: testAndOrderProblems,
      // Itself, for the specifications it holds and never shows.
      reads: [PROTO_KIT, BUILD_SAFETY, TEST_VS_SPEC],
    },
  ],
  [
    PARITY_INDEX,
    {
      totals: parityValues,
      problems: parityProblems,
      readsApproved: parityApprovedScreens,
      standing: parityStanding,
    },
  ],
  [
    PORTFOLIO_LOCK,
    {
      totals: lockValues,
      problems: lockProblems,
      readsApproved: [CYCLE_PLAN],
      standing: lockStanding,
    },
  ],
  [
    TAG_PARITY,
    {
      totals: tagParityValues,
      problems: tagParityProblems,
      readsApproved: tagParityApprovedScreens,
      standing: tagParityStanding,
    },
  ],
  [
    RESEARCH_PARITY,
    {
      totals: researchParityValues,
      problems: researchParityProblems,
      readsApproved: researchParityApprovedScreens,
      standing: researchParityStanding,
    },
  ],
  [
    RESEARCH_VAULT,
    {
      totals: researchVaultValues,
      problems: researchVaultProblems,
      readsApproved: researchVaultApprovedScreens,
      standing: researchVaultStanding,
      handoffs: true,
    },
  ],
  [
    VAULT_LOCK,
    {
      totals: vaultValues,
      problems: vaultProblems,
      readsApproved: [],
      standing: vaultStanding,
      customMachines: true,
    },
  ],
  [SCOPE_AND_SIPOC, { totals: scopeTotals }],
  [GEMBA_AND_ISSUES, { totals: gembaTotals }],
  [
    PROCESS_SEQUENCE,
    {
      totals: (values, { limits }) => stepTotals(values, limits),
      problems: (values, { limits }) => stepProblems(values, limits),
    },
  ],
  [
    STAKEHOLDER_REVIEW,
    {
      totals: reviewTotals,
      reads: [SCOPE_AND_SIPOC, GEMBA_AND_ISSUES, PROCESS_SEQUENCE],
    },
  ],
  [DESIGN_BASIS, { totals: designBasisTotals, problems: designBasisProblems }],
  [
    CAPACITY_BASIS,
    { totals: basisTotals, problems: basisProblems, reads: [TIME_STUDY] },
  ],
  [
    TIME_STUDY,
    { totals: studyTotals, problems: studyProblems, reads: [CAPACITY_BASIS] },
  ],
  [
    TAKT_AND_TOC,
    {
      totals: taktTotals,
      problems: taktProblems,
      reads: [CAPACITY_BASIS, TIME_STUDY],
    },
  ],
  [
    CONSTRAINT_REPORT,
    {
      totals: constraintTotals,
      problems: constraintProblems,
      reads: [CAPACITY_BASIS, TIME_STUDY, TAKT_AND_TOC],
    },
  ],
  [
    MASS_BALANCE,
    {
      totals: massBalanceValues,
      problems: (values) => massBalanceProblems(values),
      reads: [DESIGN_BASIS],
    },
  ],
  [
    ENERGY_BALANCE,
    {
      totals: energyBalanceValues,
      problems: (values) => energyBalanceProblems(values),
      reads: [DESIGN_BASIS, MASS_BALANCE],
    },
  ],
  [
    MEB_SUMMARY,
    {
      totals: mebSummaryValues,
      reads: [DESIGN_BASIS, MASS_BALANCE, ENERGY_BALANCE],
    },
  ],
  [
    EQUIPMENT_SCHEDULE,
    {
      totals: scheduleValues,
      problems: (values) => scheduleProblems(values),
      // Itself, for the units it holds and never shows.
      reads: [EQUIPMENT_SCHEDULE],
      peakLine: "peakCase",
    },
  ],
  [
    EQUIPMENT_DATASHEETS,
    {
      totals: datasheetValues,
      problems: datasheetProblems,
      reads: [EQUIPMENT_SCHEDULE],
    },
  ],
  [
    SITE_UTILITY_BALANCE,
    {
      totals: utilityBalanceValues,
      problems: (values) => utilityBalanceProblems(values),
      reads: [EQUIPMENT_SCHEDULE],
    },
  ],
  [
    UTILITY_INFRA_CIVIL,
    {
      totals: utilityInfraValues,
      problems: (values) => utilityInfraProblems(values),
      reads: [EQUIPMENT_SCHEDULE, SITE_UTILITY_BALANCE],
    },
  ],
  [
    CONTROL_LIMITS,
    { totals: controlLimitsValues, problems: controlLimitsProblems },
  ],
  [
    INSTRUMENT_PID,
    {
      totals: instrumentPidValues,
      problems: (values) => instrumentPidProblems(values),
      // Itself, for the machines it holds and never shows.
      reads: [INSTRUMENT_PID, CONTROL_LIMITS, HAZOP_MATRIX, SAFETY_CLOSURE],
    },
  ],
  [HAZOP_MATRIX, { totals: hazopValues, problems: hazopProblems }],
  [
    SAFETY_CLOSURE,
    {
      totals: safetyClosureValues,
      reads: [CONTROL_LIMITS, INSTRUMENT_PID, HAZOP_MATRIX],
    },
  ],
  [SPACE_SLP, { totals: spaceValues, problems: spaceProblems }],
  [
    LAYOUT_TRADE_OFF,
    { totals: layoutValues, problems: layoutProblems, reads: [SPACE_SLP] },
  ],
  [
    DES_SIMULATION,
    {
      totals: simulationValues,
      problems: simulationProblems,
      approvedFigures: true,
    },
  ],
  [SCOPE_AND_TWI, { totals: scopeValues, problems: scopeProblems }],
  [
    PARAMS_AND_SAFETY,
    {
      totals: settingsValues,
      problems: settingsProblems,
      // Itself, for what it holds of P5 and never shows, and the hazards of P5 with
      // their risks, for the AI helper.
      reads: [PARAMS_AND_SAFETY, SCOPE_AND_TWI, HAZOP_MATRIX],
    },
  ],
  [
    SOP_RELEASE,
    {
      totals: releaseValues,
      problems: releaseProblems,
      reads: [SCOPE_AND_TWI, PARAMS_AND_SAFETY],
    },
  ],
  ...allChapters.map(({ toolId }): [string, Work] => [
    toolId,
    {
      problems: (values, { offered }) => chapterProblems(values, offered),
    },
  ]),
  ...slideScreens.map((toolId): [string, Work] => [
    toolId,
    { problems: (values, { offered }) => slideProblems(values, offered) },
  ]),
  [PROBLEM_FILTER, { totals: problemTotals }],
  [STAKEHOLDER_CONTEXT, { totals: contextTotals }],
  [RESEARCH_AIMS, { totals: inquiryValues, reads: [PROBLEM_FILTER] }],
  [
    RESEARCH_BRIEF,
    {
      totals: briefValues,
      problems: briefProblems,
      reads: [PROBLEM_FILTER, STAKEHOLDER_CONTEXT, RESEARCH_AIMS],
    },
  ],
  [INVESTIGATION_PLAN, { totals: planValues, reads: [INSTRUMENT_LOG] }],
  [SOURCE_LOG, { totals: sourceValues }],
  [INSTRUMENT_LOG, { totals: instrumentValues, problems: instrumentProblems }],
  [
    FIELD_LOG,
    {
      totals: readingValues,
      problems: readingProblems,
      reads: [INSTRUMENT_LOG],
    },
  ],
  [
    DATA_REPORT,
    {
      totals: (values, around) => ({
        ...parameterValues(values, around),
        ...summaryValues(values, around),
      }),
      problems: parameterProblems,
      reads: [INVESTIGATION_PLAN, SOURCE_LOG, INSTRUMENT_LOG, FIELD_LOG],
    },
  ],
  [SEARCH_STRATEGY, { totals: searchValues, problems: searchProblems }],
  [
    SOURCE_SCREENING,
    {
      totals: screeningValues,
      problems: screeningProblems,
      reads: [SEARCH_STRATEGY],
    },
  ],
  [
    EVIDENCE_AND_PRIOR_ART,
    {
      totals: evidenceValues,
      reads: [SOURCE_SCREENING],
    },
  ],
  [
    SYNTHESIS_AND_GAPS,
    {
      totals: literatureSynthesisValues,
      reads: [SOURCE_SCREENING, EVIDENCE_AND_PRIOR_ART],
    },
  ],
  [
    CRITERIA_AND_WEIGHTS,
    { totals: criteriaValues, problems: criteriaProblems },
  ],
  [
    TECH_REGISTRY,
    {
      totals: registryValues,
      problems: wrongOptions,
      reads: [CRITERIA_AND_WEIGHTS],
    },
  ],
  [
    NORMALIZED_MCDA,
    {
      totals: mcdaValues,
      problems: tradeoffProblems,
      reads: [CRITERIA_AND_WEIGHTS, TECH_REGISTRY],
    },
  ],
  [
    SENSITIVITY_AND_GAPS,
    {
      totals: sensitivityValues,
      problems: scenarioProblems,
      reads: [CRITERIA_AND_WEIGHTS, TECH_REGISTRY],
    },
  ],
  [
    REQS_AND_CONSTRAINTS,
    { totals: requirementValues, problems: approachProblems },
  ],
  [
    SUBSYSTEMS_AND_TRL,
    {
      totals: subsystemValues,
      problems: subsystemProblems,
      reads: [REQS_AND_CONSTRAINTS],
    },
  ],
  [
    TRADE_STUDY_AND_SUPPLY,
    {
      totals: tradeValues,
      problems: tradeProblems,
      reads: [REQS_AND_CONSTRAINTS],
    },
  ],
  [
    RISK_AND_GO_NO_GO,
    {
      totals: riskAndDecisionValues,
      problems: riskProblems,
      reads: [REQS_AND_CONSTRAINTS, SUBSYSTEMS_AND_TRL, TRADE_STUDY_AND_SUPPLY],
    },
  ],
  [DOE_PLAN, { totals: doePlanValues, problems: doePlanProblems }],
  [
    PRE_TEST,
    {
      totals: preTestValues,
      problems: preTestProblems,
      // Itself, for the instruments it holds and never shows, as P6.3 does.
      reads: [PRE_TEST],
    },
  ],
  [
    RAW_TEST_DATA,
    {
      totals: rawDataValues,
      problems: rawDataProblems,
      reads: [DOE_PLAN, PRE_TEST, RAW_TEST_DATA],
    },
  ],
  [
    ANALYSIS_AND_NCR,
    {
      totals: analysisValues,
      problems: analysisProblems,
      reads: [DOE_PLAN, PRE_TEST, RAW_TEST_DATA],
    },
  ],
  [PROOF_AND_BOUNDARY, { totals: proofValues, problems: proofProblems }],
  [
    RIG_AND_BOM,
    {
      totals: rigValues,
      problems: rigProblems,
      reads: [PROOF_AND_BOUNDARY],
    },
  ],
  [
    PRE_TRIAL,
    {
      totals: preTrialValues,
      problems: preTrialProblems,
      // Itself, for the instruments it holds and never shows, as P6.2 does.
      reads: [PROOF_AND_BOUNDARY, RIG_AND_BOM, PRE_TRIAL],
    },
  ],
  [
    TRIAL_LOG,
    {
      totals: trialValues,
      problems: trialProblems,
      reads: [PROOF_AND_BOUNDARY, RIG_AND_BOM, PRE_TRIAL],
    },
  ],
  [
    POC_EVAL,
    {
      totals: evalValues,
      problems: evalProblems,
      reads: [PROOF_AND_BOUNDARY, RIG_AND_BOM, PRE_TRIAL, TRIAL_LOG],
    },
  ],
])

export const hasLiveValues = (toolId: string) => works.has(toolId)

export const screensRead = (toolId: string): readonly string[] =>
  works.get(toolId)?.reads ?? []

export const approvedScreensRead = (toolId: string): readonly string[] =>
  works.get(toolId)?.readsApproved ?? []

export const readsApprovedWork = (toolId: string) =>
  works.get(toolId)?.readsApproved !== undefined

// What a screen of a last phase shows and judges of approved work, for the version a
// signature counts for (versionOf in server/phases/phase-work.ts). Undefined for a
// screen that reads none.
export function approvedWorkShown(
  toolId: string,
  values: JsonObject,
  around: Around
): JsonObject | undefined {
  const { totals, readsApproved, standing = [] } = works.get(toolId) ?? {}

  return readsApproved && totals
    ? Object.fromEntries(
        Object.entries(totals(values, around)).filter(
          ([key]) => !standing.includes(key)
        )
      )
    : undefined
}

export const winnerLineOf = (toolId: string) => works.get(toolId)?.winnerLine

export const peakLineOf = (toolId: string) => works.get(toolId)?.peakLine

export const showsApprovedFigures = (toolId: string) =>
  works.get(toolId)?.approvedFigures === true

export const showsHandoffs = (toolId: string) =>
  works.get(toolId)?.handoffs === true

export const showsCustomMachines = (toolId: string) =>
  works.get(toolId)?.customMachines === true

export const liveValues = (
  toolId: string,
  values: JsonObject,
  around: Around = nothingAround
): JsonObject | undefined => works.get(toolId)?.totals?.(values, around)

export const hasProblemRules = (toolId: string) =>
  works.get(toolId)?.problems !== undefined

// What is wrong beyond the fields' own rules. The page shows it under the cell,
// and the server refuses to submit it (lib/tools.ts).
export const problemsIn = (
  toolId: string,
  values: JsonObject,
  around: Around = nothingAround
): FieldError[] => works.get(toolId)?.problems?.(values, around) ?? []
