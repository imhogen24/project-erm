import type { ServiceTrack } from "@/db/schema"
import type { Workbook } from "@/db/workbook-list"
import { routes } from "@/lib/project-routes"

// The pieces of work of every phase, from the three Issue Register tabs of the master
// breakdown (00). They are only names to pick in the minutes of a kick-off. Nothing
// tracks them.

export type Issue = { id: string; title: string; workbook: Workbook }

const issue = (id: string, title: string, workbook: Workbook): Issue => ({
  id,
  title,
  workbook,
})

export const issues: readonly Issue[] = [
  issue("PD-101", "Frame Problem Definition & 6-Class Stakeholders", "02A"),
  issue(
    "PD-102",
    "Execute 10-Phase Eder Life Phase & 5-Operator Matrix",
    "02A"
  ),
  issue("PD-103", "Compile Life, System & Env/Reg Requirements", "02A"),
  issue("PD-104", "Lock Pr1–Pr9 Master Design Spec (F/S/W)", "02A"),
  issue("PD-105", "Build CATK1–5 Execution Plan & Submit AG-1", "02A"),
  issue("PD-201", "Model 7-Stage TrfP (Od1->Od2 & M/E/I/L)", "02B"),
  issue("PD-202", "Build Verb+Noun Function Structure & EFIDs", "02B"),
  issue("PD-203", "Generate Morphological Matrix & Weights", "02B"),
  issue("PD-204", "Run EDP_ERM Believe Matrix & Concept Synthesis", "02B"),
  issue("PD-205", "Sketch Organ Structure & Topology & Submit AG-2", "02B"),
  issue("PD-301", "Define Constructional Reqs (RQN) & Groups (CG)", "02C"),
  issue("PD-302", "Derive Governing Mathematical Models (MM-1..n)", "02C"),
  issue("PD-303", "Create Preliminary Layout & Part Specs", "02C"),
  issue("PD-304", "Execute CAD Clash & Boothroyd DFMA Audit", "02C"),
  issue("PD-401", "Lock ASME V&V 10 Simulation Charter & BCs", "02D"),
  issue("PD-402", "Run Mesh Convergence & FEA/CFD Verification", "02D"),
  issue("PD-403", "Verify Hand-Calc Parity & Close V&V Gate (AG-4)", "02D"),
  issue("PD-501", "Build L0–L4 Assembly Tree & Master Student BOM", "02E"),
  issue("PD-502", "Execute EDDMS 7-Gate 2D Drawing QA", "02E"),
  issue("PD-503", "Freeze Manufacturing TDP & Submit AG-5", "02E"),
  issue("PD-601", "Plan Alpha/Beta Prototype Kit & Workshop Safety", "02F"),
  issue("PD-602", "Log Build Deviations & Run Spec-vs-Test Matrix", "02F"),
  issue("PD-603", "Close Student ECOs & Submit Prototype Gate (AG-6)", "02F"),
  issue("PD-701", "Run Cross-Phase Parity Audit (P1<->P6)", "02G"),
  issue("PD-702", "Compile Giesecke-Style Capstone Thesis Report", "02G"),
  issue("PD-703", "Lecturer Defense Sign-Off & Portfolio Vault Lock", "02G"),
  issue("PR-101", "Define Process Boundary & SIPOC Diagram (Track A)", "03A"),
  issue("PR-102", "Capture Gemba Field Observations & Issues Log", "03A"),
  issue("PR-103", "Build Current-State VSM & Stakeholder Sign-Off", "03A"),
  issue("PR-201", "Establish Capacity Basis & Time-Study Log", "03B"),
  issue("PR-202", "Compute OEE (Avail x Perf x Qual) & Takt Delta", "03B"),
  issue("PR-203", "Isolate Goldratt TOC Bottleneck & Sign PG-2", "03B"),
  issue("PR-301", "Lock Process Design Basis, BFD & PFD (Track B)", "03C"),
  issue("PR-302", "Close Mass & Energy Balance (MEB +/- 0.5%)", "03C"),
  issue("PR-303", "Verify Stream Tables & Submit Flowsheet Gate (PG-3)", "03C"),
  issue("PR-401", "Size Process Equipment & Run OEM vs Custom Router", "03D"),
  issue("PR-402", "Build Site Utility Demand & Connection Schedule", "03D"),
  issue("PR-403", "Verify Equipment-MEB Parity & Sign PG-4", "03D"),
  issue("PR-501", "Draft Control Philosophy & ISA-5.1 Instrument Index", "03E"),
  issue("PR-502", "Issue P&IDs & Run 5x5 IEC 61882 HAZOP Matrix", "03E"),
  issue("PR-503", "Close Critical HAZOP Actions & Sign PG-5", "03E"),
  issue("PR-601", "Design Facility / Line Layout & Material Flow", "03F"),
  issue("PR-602", "Build Discrete-Event Simulation & Trade-Offs", "03F"),
  issue("PR-603", "Verify Layout-Simulation Parity & Sign PG-6", "03F"),
  issue("PR-701", "Author Visual Standard Work & Safety SOPs", "03G"),
  issue("PR-702", "Conduct Operator Walkthrough & Sign PG-7", "03G"),
  issue("PR-801", "Run PFD<->Equip<->P&ID<->SOP Tag Parity Audit", "03H"),
  issue("PR-802", "Assemble Process Thesis & Engineering Appendices", "03H"),
  issue("PR-803", "Lecturer Defense Sign-Off & Portfolio Vault Lock", "03H"),
  issue("RD-101", "Register Problem Statement, Context & Hypotheses", "04A"),
  issue("RD-102", "Define Investigation Scope, Limits & Gaps", "04A"),
  issue("RD-103", "Lock Research Problem Definition Brief (D012)", "04A"),
  issue("RD-201", "Plan Field Investigation & Data Boundaries", "04B"),
  issue("RD-202", "Log Field Measurements & Instrument Calibration", "04B"),
  issue("RD-203", "Clean Field Dataset & Release Evidence (SW40-D08)", "04B"),
  issue("RD-301", "Build Literature & Patent Search Protocol", "04C"),
  issue("RD-302", "Synthesize Source Register & Prior-Art Matrix", "04C"),
  issue("RD-303", "Identify Knowledge Gaps & Sign Lit Review (D029)", "04C"),
  issue("RD-401", "Select Benchmark Technologies & Criteria", "04D"),
  issue("RD-402", "Run MCDA Normalization & Sensitivity Matrix", "04D"),
  issue("RD-403", "Verify Fair Comparison & Sign Benchmark Gate (D046)", "04D"),
  issue("RD-501", "Evaluate Technical, Safety & Resource Constraints", "04E"),
  issue("RD-502", "Score 5x5 Feasibility Risk & Uncertainty Register", "04E"),
  issue("RD-503", "Issue Go / Conditional / No-Go Verdict (D064)", "04E"),
  issue("RD-601", "Design DoE Matrix & Experimental Protocol", "04F"),
  issue("RD-602", "Execute Lab Trials & Log Raw Uncertainty Data", "04F"),
  issue("RD-603", "Analyze Experimental Evidence & Sign RG-6 (D079)", "04F"),
  issue("RD-701", "Define Proof-of-Concept Scope & Test Rig Plan", "04G"),
  issue("RD-702", "Build PoC Demonstrator & Log Functional Trials", "04G"),
  issue(
    "RD-703",
    "Issue PoC Evaluation & Design Recommendations (D094)",
    "04G"
  ),
  issue("RD-801", "Run Research Evidence Parity Audit (P1<->P7)", "04H"),
  issue("RD-802", "Compile Research Thesis Chapter & JSON Handoff", "04H"),
  issue("RD-803", "Supervisor Sign-Off & Chain to AC-PD or AC-PR", "04H"),
]

// Those of the phases of a route, the ones of the minutes' own phase first.
export function issuesFor(track: ServiceTrack, own: Workbook | null): Issue[] {
  const { phases } = routes[track]

  const listed = issues.filter((each) =>
    phases.some(({ workbook }) => workbook === each.workbook)
  )

  return [
    ...listed.filter(({ workbook }) => workbook === own),
    ...listed.filter(({ workbook }) => workbook !== own),
  ]
}

// "PD-201 Model 7-Stage TrfP (Od1->Od2 & M/E/I/L)".
export const issueName = ({ id, title }: Issue) => `${id} ${title}`

// The same for an ID that was picked, listed on the route or not.
export function nameOfIssue(id: string) {
  const found = issues.find((each) => each.id === id)

  return found ? issueName(found) : id
}
