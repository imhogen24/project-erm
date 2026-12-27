import type { JsonObject } from "@imhogen/engine/db/schema"

import type { MinutesFormCode } from "@/db/minutes-lists"
import type { Workbook } from "@/db/workbook-list"

// The minutes a seeded database has (seed-minutes.ts).

type Known = {
  facilitator: string
  noteTaker: string
  // The day this many days after the meeting, as on the sheet.
  after: (days: number) => string
  // The link of a row to a record of the project by its name, or none.
  linkTo: (name: string) => { link?: string }
}

export type SampleMinutes = {
  requestId: string
  workbook: Workbook
  form: MinutesFormCode
  facilitator: string
  // Whoever makes the draft.
  noteTaker: string
  title: string
  start: string
  end: string
  supervisorNote: string
  // Someone with no account, after the team in the attendance.
  guest?: { name: string; role: string }
  // What the form holds beyond the meeting and the attendance of the team.
  values: (known: Known) => JsonObject
}

const ESI = "design.lead@university.example"

const ABENA = "cad.specialist@university.example"

// The sheet's own blank page (T6 of 00E). Its linked refs name another phase, so they
// are left out.
const blankPage: SampleMinutes = {
  requestId: "IGA-2026-006",
  workbook: "02A",
  form: "MIN_BLANK_PAD",
  facilitator: ESI,
  noteTaker: ABENA,
  title: "Ad-Hoc Workshop Session — Bearing Housing Tolerance Check",
  start: "11:00",
  end: "11:30",
  supervisorNote: "Not required for Blank Pad",
  values: ({ facilitator, noteTaker, after }) => ({
    notes: [
      {
        topic: "Pillow block bearing P205 bore fit",
        minutes: 15,
        notes: "Local workshop lathe holds ±0.03 mm on 25 mm shaft.",
        followUp: "Specify H7/k6 transition fit on 2D shaft drawing.",
      },
      {
        topic: "Fastener standardization (M8 vs M10)",
        minutes: 15,
        notes: "Using M10 SS304 throughout frame reduces wrench changes.",
        followUp: "Update Master BOM fasteners to M10x30 SS304.",
      },
    ],
    parked: [
      {
        topic: "Powder-coat color selection",
        reason: "Pick safety yellow vs food-grade white before fabrication",
        owner: noteTaker,
        targetDate: after(3),
        status: "Open",
      },
    ],
    tasks: [
      {
        action: "Revise BOM-12 fastener qty to 24 pcs M10x30 SS304",
        assignee: facilitator,
        dueDate: after(1),
        priority: "Medium",
        status: "Open",
      },
    ],
  }),
}

// The sheet's discovery (T1 of 00E). Esi and Abena take the parts of its team.
const discovery: SampleMinutes = {
  requestId: "IGA-2026-006",
  workbook: "02A",
  form: "MIN_DISCOVERY",
  facilitator: ESI,
  noteTaker: ABENA,
  title: "Stakeholder Discovery — Cassava Processing Cooperative",
  start: "09:00",
  end: "10:00",
  supervisorNote: "Async review via minutes",
  guest: { name: "Nana Adjei", role: "Stakeholder (Co-op Operator)" },
  values: ({ facilitator, noteTaker, after, linkTo }) => ({
    recordingAgreed: true,
    discussion: [
      {
        topic: "Manual peeling bottleneck & flesh loss",
        minutes: 15,
        statement:
          "Operators lose 18–22% cassava flesh using hand knives at 40 kg/hr.",
        clarification:
          "Core need: reduce flesh loss <=10% and raise throughput (no cutter assumed).",
        scope: "AC-PD.P1 LP-01 / DS-001",
      },
      {
        topic: "Hygiene & washdown environment",
        minutes: 15,
        statement:
          "Floor is washed daily with pressurized water; mild steel rusts in 3 months.",
        clarification:
          "Constraint locked: food-contact surfaces must resist washdown corrosion.",
        scope: "AC-PD.P1 DS-005 (SS304)",
      },
      {
        topic: "Single-phase power limit at co-op",
        minutes: 15,
        statement:
          "Workshop has 230V single-phase 30A breaker; no 3-phase supply.",
        clarification: "Hard power cap <=2.2 kW single-phase motor.",
        scope: "AC-PD.P1 DS-008",
      },
      {
        topic: "Tuber size variation (40–110 mm)",
        minutes: 15,
        statement:
          "Harvested roots range 40–110 mm diameter and crooked geometry.",
        clarification: "Must accommodate geometric variance without jamming.",
        scope: "AC-PD.P1 DS-003",
      },
    ],
    primaryOutcome:
      "Validated 4 core operational constraints (throughput, flesh loss, SS304 washdown, 230V limit) for AC-PD.P1 Master Design Spec.",
    stakeholderNext:
      "Supply 50 kg sample cassava batch for P6 baseline peel-loss test.",
    teamNext:
      "Populate LP-01..08 and Pr1–Pr9 Master Design Spec in 02A_IGA_AC_PD_P1.",
    parked: [
      {
        topic: "Automated bagging conveyor downstream",
        reason: "Out of AC-PD.P1 scope; defer to AC-PR.P3 plant layout",
        owner: facilitator,
        targetDate: after(14),
        status: "Resolved",
      },
    ],
    tasks: [
      {
        action: "Translate DSC-01..04 into Pr1–Pr9 requirements (0 TBDs)",
        ...linkTo("P1.6 · DS-001"),
        assignee: facilitator,
        dueDate: after(3),
        priority: "High",
        status: "Resolved",
      },
      {
        action: "Measure 30-root diameter distribution at co-op",
        ...linkTo("P1.3 · LP-002"),
        assignee: noteTaker,
        dueDate: after(5),
        priority: "Medium",
        status: "Resolved",
      },
    ],
  }),
}

// A huddle the association's mentor wrote down, with one student to report.
const huddle: SampleMinutes = {
  requestId: "IGA-2026-011",
  workbook: "02A",
  form: "MIN_TEAM_SYNC",
  facilitator: "association.lead@university.example",
  noteTaker: "mentor@millworks.example",
  title: "Weekly Design Huddle — Peeler Brief",
  start: "16:00",
  end: "16:30",
  supervisorNote: "Optional for weekly sync",
  values: ({ facilitator, after }) => ({
    workstreams: [
      {
        member: facilitator,
        completed: "Timed three members peeling 20 kg by hand for the brief.",
        blocker: "Still waiting for the workshop's list of steel in stock.",
        reference: "AC-PD.P1",
        syncStatus: "At Risk",
      },
    ],
    parked: [
      {
        topic: "Pedal drive for days without power",
        reason: "Out of AC-PD.P1 scope; compare drives in AC-PD.P2",
        owner: facilitator,
        targetDate: after(14),
        status: "Open",
      },
    ],
  }),
}

export const sampleMinutes = [blankPage, discovery, huddle]
