import type { JsonObject } from "@imhogen/engine/db/schema"

import { sampleMatrix } from "./seed-concepts"

// Concept Synthesis (P4.2) and Believe & Pugh (P4.3) of the cassava peeler, as the sheet
// has them. The sheet has no evidence, so that is written here.

const rows: { letters: string; concept: JsonObject }[] = [
  {
    letters: "AAAAAAAA",
    concept: {
      name: "Modular Dual-Drum Abrasive Peeler + Perforated Grater",
      meetsFixed: "Yes",
      cost: 3850,
      strength:
        "Clean separation of peel & grate; single 2.2 kW motor; easy washdown",
      risk: "Belt tensioning maintenance required",
    },
  },
  {
    letters: "BBBBBBBA",
    concept: {
      name: "Single-Chamber Brush Peeler & Hammermill Combo",
      meetsFixed: "Partial",
      // The sheet names the mash size, which is no Fixed specification. This one, the
      // peel loss, is.
      notMet: "DS-002",
      cost: 4300,
      strength: "Compact single-drum footprint",
      risk: "Hammermill crushes rather than grates; excess starch loss",
    },
  },
  {
    letters: "CCCCCCCC",
    concept: {
      name: "PLC-Indexed Carborundum Peeler + Servo Grater",
      meetsFixed: "Yes",
      cost: 9400,
      strength: "Fully automated batch timing & high throughput",
      risk: "Exceeds student prototype budget by >2x; complex spares",
    },
  },
]

// SAFETY: the sample's own rows, each with its list of options.
const matrix = sampleMatrix.matrix as { options: { solution: string }[] }[]

const picked = (letter: string, row: number) => ({
  letter,
  text: matrix[row]!.options[letter.charCodeAt(0) - 65]!.solution,
})

export const sampleSynthesis: JsonObject = {
  concepts: rows.map(({ concept }) => concept),
  path: {
    own: {},
    // By the place of each concept, which has no ID before the first save.
    cells: Object.fromEntries(
      rows.map(({ letters }, at) => [
        `#${at}`,
        Object.fromEntries(
          [...letters].map((letter, row) => [
            `MR-0${row + 1}`,
            { option: picked(letter, row) },
          ])
        ),
      ])
    ),
  },
}

const concepts = ["C1", "C2", "C3"]

// Knowledge and Confidence of C1, C2 and C3 for each criterion, and what the
// confidence is based on.
const believe = [
  {
    scores: [0.9, 0.92, 0.7, 0.65, 0.9, 0.88],
    evidence: "Checked against each Fixed row of the specification",
  },
  {
    scores: [0.92, 0.9, 0.75, 0.7, 0.85, 0.85],
    evidence: "Abrasive peeling is described in published studies",
  },
  {
    scores: [0.88, 0.88, 0.68, 0.65, 0.85, 0.82],
    evidence: "Mass balance for a 15 kg batch",
  },
  {
    scores: [0.92, 0.94, 0.85, 0.8, 0.55, 0.5],
    evidence: "Asked two local welding shops",
  },
  {
    scores: [0.9, 0.9, 0.8, 0.75, 0.3, 0.25],
    evidence: "Priced parts list from two shops",
  },
  {
    scores: [0.88, 0.9, 0.72, 0.7, 0.8, 0.78],
    evidence: "SS304 parts and open covers in the sketches",
  },
  {
    scores: [0.9, 0.9, 0.78, 0.75, 0.88, 0.85],
    evidence: "Contactor brake datasheet",
  },
  {
    scores: [0.94, 0.92, 0.85, 0.82, 0.45, 0.4],
    evidence: "Seen in stock at two local shops",
  },
]

const pugh = [
  {
    criterion: "Peel Efficiency & Mash Fineness",
    weight: 25,
    scores: [4.8, 3.2, 4.7],
    rationale: "C1 dual-drum isolates peel waste from grating",
  },
  {
    criterion: "Operator Safety & Washdown Hygiene",
    weight: 25,
    scores: [4.8, 3.8, 4.5],
    rationale: "C1 interlocked lid + tool-free hinged covers",
  },
  {
    criterion: "Prototype BOM Cost Affordability",
    weight: 20,
    scores: [4.9, 4.2, 1.8],
    rationale: "C1 within budget; C3 servo/PLC breaches cap",
  },
  {
    criterion: "Local Fabrication & Maintainability",
    weight: 15,
    scores: [4.8, 4.3, 2.2],
    rationale: "C1 uses standard lathe/welding & local belts",
  },
  {
    criterion: "Drive Compactness & Reliability",
    weight: 15,
    scores: [4.6, 3.9, 4],
    rationale: "C1 single 2.2 kW motor drives both drums",
  },
]

const risks = [
  {
    risk: "Excessive cassava flesh loss (>12%) from aggressive abrasive grit",
    severity: "Medium",
    plan: "Use controlled 2.0 mm diamond-knurled SS304 liner & timed batch test",
    owner: "DE",
    status: "Closed",
  },
  {
    risk: "Belt slip under wet washdown or peak grating torque",
    severity: "Medium",
    plan: "Enclose V-belt drive in IP54 guard & size dual-A belt at 1.5x service factor",
    owner: "AN",
    status: "Closed",
  },
  {
    risk: "Operator hand reach into rotating grater drum during feeding",
    severity: "High",
    plan: "Add baffled feed chute (>250 mm reach guard) + limit-switch lid interlock",
    owner: "DE",
    status: "Closed",
  },
  {
    risk: "Mash bridging on 42° discharge chute at high moisture",
    severity: "Low",
    plan: "Mirror-polish SS304 chute (Ra <=0.8 um) & steepen to 45° if needed in P3",
    owner: "CA",
    status: "Open",
  },
]

const byRow = <Row, Held>(of: readonly Row[], held: (row: Row) => Held) =>
  Object.fromEntries(of.map((row, index) => [String(index + 1), held(row)]))

// RSK-C4 is still open, as in the sheet.
export const sampleChoice: JsonObject = {
  believe: {
    own: byRow(believe, ({ evidence }) => ({ evidence })),
    cells: Object.fromEntries(
      concepts.map((concept, at) => [
        concept,
        byRow(believe, ({ scores }) => ({
          knowledge: scores[at * 2]!,
          confidence: scores[at * 2 + 1]!,
        })),
      ])
    ),
  },
  pugh: {
    own: byRow(pugh, ({ criterion, weight, rationale }) => ({
      criterion,
      weight,
      rationale,
    })),
    cells: Object.fromEntries(
      concepts.map((concept, at) => [
        concept,
        byRow(pugh, ({ scores }) => ({ score: scores[at]! })),
      ])
    ),
  },
  risks,
}

// The same once every risk is settled.
export const sampleChoiceSettled: JsonObject = {
  ...sampleChoice,
  risks: risks.map((row) => ({ ...row, status: "Closed" })),
}
