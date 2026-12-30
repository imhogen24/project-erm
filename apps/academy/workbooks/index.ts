import type { ToolDefinition } from "@imhogen/engine/tools/define-tool"

import { chaptersOf } from "@/lib/thesis"
import { inUse } from "@/server/workbook-tools"

import { cyclePlan } from "./02A/cycle-plan"
import { designBrief } from "./02A/design-brief"
import { lifePhaseAnalysis } from "./02A/life-phase-analysis"
import { masterDesignSpec } from "./02A/master-design-spec"
import { planAndStrategy } from "./02A/plan-and-strategy"
import { envRegReqs, lifePhaseReqs, systemReqs } from "./02A/requirements"
import { believeAndPugh } from "./02B/believe-and-pugh"
import { conceptSynthesis } from "./02B/concept-synthesis"
import { functionStructure } from "./02B/function-structure"
import { morphMatrix } from "./02B/morph-matrix"
import { organs } from "./02B/organs"
import { transformation } from "./02B/transformation"
import { cadClashDfma } from "./02C/cad-clash-dfma"
import { constrReqsLoads } from "./02C/constr-reqs-loads"
import { definitiveSpec } from "./02C/definitive-spec"
import { mathGroups } from "./02C/math-groups"
import { prelimLayout } from "./02C/prelim-layout"
import { feaResults } from "./02D/fea-results"
import { meshParity } from "./02D/mesh-parity"
import { vvCharter } from "./02D/vv-charter"
import { assyTree } from "./02E/assy-tree"
import { eddmsQa } from "./02E/eddms-qa"
import { masterBom } from "./02E/master-bom"
import { buildSafety } from "./02F/build-safety"
import { protoKit } from "./02F/proto-kit"
import { testVsSpec } from "./02F/test-vs-spec"
import { parityIndex } from "./02G/parity-index"
import { portfolioLock } from "./02G/portfolio-lock"
import { gembaAndIssues } from "./03A/gemba-and-issues"
import { processSequence } from "./03A/process-sequence"
import { scopeAndSipoc } from "./03A/scope-and-sipoc"
import { stakeholderReview } from "./03A/stakeholder-review"
import { capacityBasis } from "./03B/capacity-basis"
import { constraintReport } from "./03B/constraint-report"
import { taktAndToc } from "./03B/takt-and-toc"
import { timeStudy } from "./03B/time-study"
import { designBasis } from "./03C/design-basis"
import { energyBalance } from "./03C/energy-balance"
import { massBalance } from "./03C/mass-balance"
import { mebSummary } from "./03C/meb-summary"
import { equipmentDatasheets } from "./03D/equipment-datasheets"
import { equipmentSchedule } from "./03D/equipment-schedule"
import { siteUtilityBalance } from "./03D/site-utility-balance"
import { utilityInfraCivil } from "./03D/utility-infra-civil"
import { controlLimits } from "./03E/control-limits"
import { hazopMatrix } from "./03E/hazop-matrix"
import { instrumentPid } from "./03E/instrument-pid"
import { safetyClosure } from "./03E/safety-closure"
import { desSimulation } from "./03F/des-simulation"
import { layoutTradeOff } from "./03F/layout-trade-off"
import { spaceSlp } from "./03F/space-slp"
import { paramsAndSafety } from "./03G/params-and-safety"
import { scopeAndTwi } from "./03G/scope-and-twi"
import { sopRelease } from "./03G/sop-release"
import { tagParity } from "./03H/tag-parity"
import { vaultLock } from "./03H/vault-lock"
import { problemFilter } from "./04A/problem-filter"
import { researchAims } from "./04A/research-aims"
import { researchBrief } from "./04A/research-brief"
import { stakeholderContext } from "./04A/stakeholder-context"
import { dataReport } from "./04B/data-report"
import { fieldLog } from "./04B/field-log"
import { instrumentLog } from "./04B/instrument-log"
import { investigationPlan } from "./04B/investigation-plan"
import { sourceLog } from "./04B/source-log"
import { evidenceAndPriorArt } from "./04C/evidence-and-prior-art"
import { searchStrategy } from "./04C/search-strategy"
import { sourceScreening } from "./04C/source-screening"
import { synthesisAndGaps } from "./04C/synthesis-and-gaps"
import { criteriaAndWeights } from "./04D/criteria-and-weights"
import { normalizedMcda } from "./04D/normalized-mcda"
import { sensitivityAndGaps } from "./04D/sensitivity-and-gaps"
import { techRegistry } from "./04D/tech-registry"
import { reqsAndConstraints } from "./04E/reqs-and-constraints"
import { riskAndGoNoGo } from "./04E/risk-and-go-no-go"
import { subsystemsAndTrl } from "./04E/subsystems-and-trl"
import { tradeStudyAndSupply } from "./04E/trade-study"
import { analysisAndNcr } from "./04F/analysis-and-ncr"
import { doePlan } from "./04F/doe-plan"
import { preTest } from "./04F/pre-test"
import { rawTestData } from "./04F/raw-test-data"
import { pocEval } from "./04G/poc-eval"
import { preTrial } from "./04G/pre-trial"
import { proofAndBoundary } from "./04G/proof-and-boundary"
import { rigAndBom } from "./04G/rig-and-bom"
import { trialLog } from "./04G/trial-log"
import { researchParity } from "./04H/research-parity"
import { researchVault } from "./04H/research-vault"
import { slidesTool } from "./defence-slides"
import { chapterTool } from "./thesis-chapter"

const thesisOf = (workbook: "02G" | "03H" | "04H") =>
  chaptersOf(workbook).map((chapter) => chapterTool(workbook, chapter))

// Every screen of every finished workbook, in the order the menu lists them. A
// new one is added here, and its ID in server/workbook-tools.ts.
const built: ToolDefinition[] = [
  designBrief,
  lifePhaseAnalysis,
  lifePhaseReqs,
  systemReqs,
  envRegReqs,
  masterDesignSpec,
  planAndStrategy,
  cyclePlan,
  transformation,
  functionStructure,
  morphMatrix,
  conceptSynthesis,
  believeAndPugh,
  organs,
  constrReqsLoads,
  mathGroups,
  prelimLayout,
  definitiveSpec,
  cadClashDfma,
  vvCharter,
  meshParity,
  feaResults,
  masterBom,
  assyTree,
  eddmsQa,
  protoKit,
  buildSafety,
  testVsSpec,
  parityIndex,
  portfolioLock,
  ...thesisOf("02G"),
  slidesTool("02G"),
  scopeAndSipoc,
  gembaAndIssues,
  processSequence,
  stakeholderReview,
  capacityBasis,
  timeStudy,
  taktAndToc,
  constraintReport,
  designBasis,
  massBalance,
  energyBalance,
  mebSummary,
  equipmentSchedule,
  equipmentDatasheets,
  siteUtilityBalance,
  utilityInfraCivil,
  controlLimits,
  instrumentPid,
  hazopMatrix,
  safetyClosure,
  spaceSlp,
  layoutTradeOff,
  desSimulation,
  scopeAndTwi,
  paramsAndSafety,
  sopRelease,
  tagParity,
  vaultLock,
  ...thesisOf("03H"),
  slidesTool("03H"),
  problemFilter,
  stakeholderContext,
  researchAims,
  researchBrief,
  investigationPlan,
  sourceLog,
  instrumentLog,
  fieldLog,
  dataReport,
  searchStrategy,
  sourceScreening,
  evidenceAndPriorArt,
  synthesisAndGaps,
  criteriaAndWeights,
  techRegistry,
  normalizedMcda,
  sensitivityAndGaps,
  reqsAndConstraints,
  subsystemsAndTrl,
  tradeStudyAndSupply,
  riskAndGoNoGo,
  doePlan,
  preTest,
  rawTestData,
  analysisAndNcr,
  proofAndBoundary,
  rigAndBom,
  preTrial,
  trialLog,
  pocEval,
  researchParity,
  researchVault,
  ...thesisOf("04H"),
  slidesTool("04H"),
]

// The screens of a workbook that still misses some.
const unfinished: ToolDefinition[] = []

export const allTools: readonly ToolDefinition[] = inUse(built, unfinished)
