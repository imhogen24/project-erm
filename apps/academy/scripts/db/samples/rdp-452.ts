import type { Database } from "@/db"
import type { JsonObject } from "@/db/schema"
import { PASS, PENDING } from "@/lib/phase-audit"
import type { SigningRole } from "@/lib/phase-signers"
import { TAG_PARITY, toolIdOf, VAULT_LOCK } from "@/lib/tool-id"
import { AUDITS, type AuditId } from "@/workbooks/03H/tag-tables"

import { handInPhases, type HandedPhase } from "../hand-in-phases"
import { controlPhaseRecords } from "../seed-controls"
import {
  atKnust,
  mensahBonsu,
  type SeedPerson,
  type SeedProject,
} from "../seed-data"
import { linePhaseRecords } from "../seed-energy-balance"
import {
  equipmentPhaseRecords,
  sampleSiteSupplyLimits,
} from "../seed-equipment"
import {
  factoryLayoutRecords,
  sampleTargetThroughput,
} from "../seed-factory-layout"
import { seedLineClosing } from "../seed-line-closing"
import { capacityRecords, mappingRecords } from "../seed-process-phases"
import { fillScreens } from "../seed-screens"
import { standardWorkRecords } from "../seed-standard-work"
import type { IdOf } from "../seed-supervisors"
import type { Sample } from "./sample"

// Two process projects whose last phase is open, one for each route: a new line with four
// of its five tag audits on Pass, and an improved line whose only audit nobody has
// answered. The new line also has its hours, its chapters and one custom machine under way
// (seed-line-closing.ts). Every earlier phase went through the app's own steps.

export const NEW_LINE_PROJECT = "IGA-2026-452"

export const IMPROVED_LINE_PROJECT = "IGA-2026-452-2"

export const newLineLead: SeedPerson = {
  name: "Abena Owusu",
  email: "line.closing@university.example",
  details: atKnust("student", "+233 27 452 4520"),
}

export const improvedLineLead: SeedPerson = {
  name: "Kofi Sarfo",
  email: "improved.closing@university.example",
  details: atKnust("student", "+233 27 452 4521"),
}

const drawing: SigningRole[] = ["PL", "DE", "AN"]

const checking: SigningRole[] = ["PL", "AN", "CA"]

const instructing: SigningRole[] = ["PL", "DE", "TE"]

// The working days before the seed on which a phase was handed in and approved.
type Days = readonly [submitted: number, approved: number]

type Handed = Omit<HandedPhase, "submitted" | "approved">

const onDays = (phases: readonly Handed[], days?: Days): HandedPhase[] =>
  phases.map((phase, index) => {
    const last = (phases.length - index) * 2

    return {
      ...phase,
      submitted: days?.[0] ?? last + 1,
      approved: days?.[1] ?? last,
    }
  })

// P3 to P7 of a new line, complete.
export const newLinePhases = (by: SeedPerson, days?: Days): HandedPhase[] =>
  onDays(
    [
      { workbook: "03C", roles: drawing, records: linePhaseRecords(by) },
      {
        workbook: "03D",
        roles: drawing,
        records: equipmentPhaseRecords(by),
        limits: sampleSiteSupplyLimits,
      },
      { workbook: "03E", roles: checking, records: controlPhaseRecords(by) },
      {
        workbook: "03F",
        roles: checking,
        records: factoryLayoutRecords(by),
        limits: [sampleTargetThroughput],
      },
      { workbook: "03G", roles: instructing, records: standardWorkRecords(by) },
    ],
    days
  )

// P1, P2, P6 and P7 of an existing line, complete.
export const improvedLinePhases = (
  by: SeedPerson,
  days?: Days
): HandedPhase[] =>
  onDays(
    [
      { workbook: "03A", roles: drawing, records: mappingRecords(by) },
      { workbook: "03B", roles: drawing, records: capacityRecords(by) },
      {
        workbook: "03F",
        roles: checking,
        records: factoryLayoutRecords(by),
        limits: [sampleTargetThroughput],
      },
      {
        workbook: "03G",
        roles: instructing,
        records: standardWorkRecords(by, "existing"),
      },
    ],
    days
  )

const explained = new Map<AuditId, string>([
  [
    "QA-03",
    "EQ-04, EQ-06 and EQ-08 are only switched on and off, so nothing on them is measured.",
  ],
  [
    "QA-04",
    "EQ-04, EQ-06, EQ-08 and EQ-10 run guarded and at room temperature. The study found no deviation of their own.",
  ],
])

// The answers of the new line: QA-05 waits, the others are on Pass.
export const sampleTagParity: JsonObject = {
  audits: AUDITS.map(({ row }) => ({
    ...row,
    check: row.id === "QA-05" ? PENDING : PASS,
    explanation: explained.get(row.id) ?? "",
  })),
}

async function reachClosing(database: Database, idOf: IdOf): Promise<void> {
  const reached = await handInPhases(database, idOf, {
    requestId: NEW_LINE_PROJECT,
    serviceTrack: "AC-PR-B",
    leader: newLineLead,
    supervisor: mensahBonsu,
    phases: newLinePhases(newLineLead),
  })

  if (reached) {
    await fillScreens(
      database,
      {
        projectId: reached.projectId,
        requestId: NEW_LINE_PROJECT,
        records: [
          { by: newLineLead, toolId: TAG_PARITY, values: sampleTagParity },
        ],
      },
      idOf
    )
    await seedLineClosing(database, idOf, {
      projectId: reached.projectId,
      requestId: NEW_LINE_PROJECT,
      leader: newLineLead,
      supervisor: mensahBonsu,
    })
  }

  await handInPhases(database, idOf, {
    requestId: IMPROVED_LINE_PROJECT,
    serviceTrack: "AC-PR-A",
    leader: improvedLineLead,
    supervisor: mensahBonsu,
    phases: improvedLinePhases(improvedLineLead),
  })
}

const NEW_WORKSPACE = "Flour Line Closing Team 2026"

const IMPROVED_WORKSPACE = "Improved Line Closing Team 2026"

const shared = {
  leaderAlso: ["DE", "AN", "CA", "TE"],
  teamKind: "university_course",
  group: "knustMechanical",
  supervisor: {
    name: mensahBonsu.name,
    email: mensahBonsu.email,
    phone: "+233 50 123 4567",
    title: "Senior Lecturer (Course PM)",
  },
  supervisorAccepted: mensahBonsu,
  proposedFrom: "2027-01-04",
  isAgreed: true,
  calendarDaysAgo: 13,
  askedDaysAgo: 14,
} satisfies Partial<SeedProject>

export const closingLines: Sample = {
  people: [newLineLead, improvedLineLead],
  workspaces: [
    {
      name: NEW_WORKSPACE,
      plan: "academy_free",
      owner: newLineLead,
      members: [],
    },
    {
      name: IMPROVED_WORKSPACE,
      plan: "academy_free",
      owner: improvedLineLead,
      members: [],
    },
  ],
  project: {
    ...shared,
    requestId: NEW_LINE_PROJECT,
    name: "Cassava Flour Line Ready to Close",
    serviceTrack: "AC-PR-B",
    workspace: NEW_WORKSPACE,
    team: [{ person: newLineLead, role: "PL" }],
    details: {
      problemStatement:
        "A new cassava flour line near Techiman is designed from its flow diagram to its work instructions. Show that every drawing, list and instruction names the same machines and instruments before the design is handed over.",
      academicLevel: "final_year_capstone",
      defenceDate: "2027-04-26",
      durationWeeks: 16,
      output: "new_line",
    },
  },
  alsoProject: [
    {
      ...shared,
      requestId: IMPROVED_LINE_PROJECT,
      name: "Improved Cassava Line Ready to Close",
      serviceTrack: "AC-PR-A",
      workspace: IMPROVED_WORKSPACE,
      team: [{ person: improvedLineLead, role: "PL" }],
      details: {
        problemStatement:
          "A cassava flour line near Techiman was mapped, timed and laid out again, and its operators have new work instructions. Show that the layout, the simulation and the instructions speak of the same stations before the project closes.",
        academicLevel: "final_year_capstone",
        defenceDate: "2027-04-26",
        durationWeeks: 16,
        output: "existing_process",
      },
    },
  ],
  more: reachClosing,
  previews: [
    {
      screen: "Tag Parity & Index of a new line (RDP-452)",
      loginAs: newLineLead.email,
      path: `/projects/<the id of ${NEW_LINE_PROJECT}, from its tile>/tools/${TAG_PARITY}`,
      expect:
        'P8.1 Tag Parity & Index, under Thesis and closing before the folder Chapters. Phase index: P1 and P2 say "-" and Not needed, P3 to P7 version 1 and Verified. Tag parity audit: all five needed, Broken links None in each, QA-01 to QA-04 on Pass (QA-03 names EQ-04, EQ-06 and EQ-08, QA-04 those and EQ-10) and QA-05 on Pending with six open points: HAZ-06, P-101, V-101, V-302, PSV-301 and CAL-01. Totals: 5 of 5, 2, 4 of 5, 0 and Parity "Not verified yet" in red. QA-05 on Pass with a text that names five of the six says "Say something about each open point by its ID:" with the sixth; with all six Parity says "100% tag parity". Fail with no text says "Say what must be done." Export PDF has both tables. Check light, dark, the keyboard alone and 375px, where each row is a card. Reset the database afterwards.',
    },
    {
      screen: "The checks of the last phase of a new line (RDP-452)",
      loginAs: newLineLead.email,
      path: `/projects/<the id of ${NEW_LINE_PROJECT}>/phases/03H`,
      expect:
        'P8 Thesis and closing, Open. G-8.1 Passed ("5 of 5"), G-8.2 Failed ("4 of 5", "Not passed: QA-05."), G-8.3 Passed ("6 of 6"), then T-1 and T-2, both Failed. Release list: REL-01 to REL-03, all on Not checked. Sign-off: PL "Tag parity, hours and thesis", DE "Process, equipment and work instructions", AN "Capacity or utilities, hazards and simulation", nobody signed. Once QA-05 passes, so does G-8.2.',
    },
    {
      screen: "Tag Parity & Index of an existing line (RDP-452)",
      loginAs: improvedLineLead.email,
      path: `/projects/<the id of ${IMPROVED_LINE_PROJECT}, from its tile>/tools/${TAG_PARITY}`,
      expect:
        'P3, P4 and P5 say Not needed, P1, P2, P6 and P7 Verified. QA-01 to QA-04 say Not needed under Needed? and QA result, with "-" in place of a list and a text box, and only QA-05 can be answered. Its one open point is CAL-01, as the baseline of the simulation is 860 and the approved output 533.33. On Pass with CAL-01 named, Audits passed says "1 of 1" and Parity "100% tag parity". Export PDF has "-" in the same cells. Check light, dark, the keyboard alone and 375px. Reset the database afterwards.',
    },
    {
      screen: "Portfolio & Vault Lock of a new line (RDP-453)",
      loginAs: newLineLead.email,
      path: `/projects/<the id of ${NEW_LINE_PROJECT}, from its tile>/tools/${VAULT_LOCK}`,
      expect:
        'P8.3 Portfolio & Vault Lock, between P8.1 and the folder Chapters. Closing checklist: ARC-03 Done, ARC-04 Optional, the other four At final approval. Custom machines: EQ-02 Linked with its project, EQ-05 and EQ-07 on the Waiting list. Hours and findings: P1 and P2 say "Not needed" with "-" in every cell, the other six rows are filled in. Totals: 101, 99.5, -1.5 h, -1.5% and "Within 10%". 40 as the actual hours of P6 says "Over 10%: review the effort", 0 says "Enter a number above 0." and an empty one makes G-8.3 on the phase page say "Not complete: P6." Export PDF has the same. Check light, dark, the keyboard alone and 375px. Reset the database afterwards.',
    },
    {
      screen: "Portfolio & Vault Lock of an existing line (RDP-453)",
      loginAs: improvedLineLead.email,
      path: `/projects/<the id of ${IMPROVED_LINE_PROJECT}, from its tile>/tools/${VAULT_LOCK}`,
      expect:
        'Nothing typed yet. P3, P4 and P5 say "Not needed", and Project setup, P1, P2, P6 and "P7 and P8" can be typed in. Custom machines has the Abrasive Drum Peeler from P2 on the Waiting list, so ARC-03 is Done.',
    },
    {
      screen: "The two pictures of the thesis cover (RDP-453)",
      loginAs: newLineLead.email,
      path: `/projects/<the id of ${NEW_LINE_PROJECT}>/tools/${toolIdOf("03H", "CH-01")}`,
      expect:
        'Cover picture with the plant layout, then Process flow sheet with the flow diagram. Approved. Export PDF on the page Thesis shows them side by side on the title sheet, over "Plant layout" and "Process flow sheet". Another picture as the process flow sheet takes the approval back.',
    },
    {
      screen: "Portfolio & Vault Lock, as the supervisor (RDP-453)",
      loginAs: mensahBonsu.email,
      path: `/projects/<the id of ${NEW_LINE_PROJECT}>/tools/${VAULT_LOCK}`,
      expect:
        'All of it as text, with nothing to type in but a comment, also on each row of the hours. As ops@imhogen.example the address says "Page not found".',
    },
    {
      screen: "Tag Parity & Index, as the supervisor (RDP-452)",
      loginAs: mensahBonsu.email,
      path: `/projects/<the id of ${NEW_LINE_PROJECT}>/tools/${TAG_PARITY}`,
      expect:
        'All of it as text, with nothing to type in but a comment, which each row of the audit takes, such as QA-03. As ops@imhogen.example the address says "Page not found".',
    },
  ],
}
