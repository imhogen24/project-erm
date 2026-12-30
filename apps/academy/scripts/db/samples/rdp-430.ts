import type { Database } from "@/db"
import type { SigningRole } from "@/lib/phase-signers"
import { CONTROL_LIMITS, HAZOP_MATRIX, SAFETY_CLOSURE } from "@/lib/tool-id"

import { handInPhases } from "../hand-in-phases"
import { sampleControlLimits } from "../seed-controls"
import { atKnust, mensahBonsu, type SeedPerson } from "../seed-data"
import { linePhaseRecords } from "../seed-energy-balance"
import {
  equipmentPhaseRecords,
  sampleSiteSupplyLimits,
} from "../seed-equipment"
import { sampleHazop, sampleSafetyClosure } from "../seed-hazop"
import { instrumentRecord, sampleInstruments } from "../seed-instruments"
import { fillScreens } from "../seed-screens"
import type { IdOf } from "../seed-supervisors"
import type { Sample } from "./sample"

// A team that decides how its line is controlled, the sample of workbook 03E. Its P3 and
// P4 have the answers of IGA-2026-426, submitted and approved.

const kojoAntwi: SeedPerson = {
  name: "Kojo Antwi",
  email: "controls.lead@university.example",
  details: atKnust("student", "+233 27 430 4300"),
}

const requestId = "IGA-2026-430"

const workspace = "Flour Line Controls Team 2026"

const signers: SigningRole[] = ["PL", "DE", "AN"]

// Hands in P4 and has it approved, then fills in P5 with nobody signed.
async function reachControls(database: Database, idOf: IdOf): Promise<void> {
  const reached = await handInPhases(database, idOf, {
    requestId,
    serviceTrack: "AC-PR-B",
    leader: kojoAntwi,
    supervisor: mensahBonsu,
    phases: [
      {
        workbook: "03D",
        roles: signers,
        records: equipmentPhaseRecords(kojoAntwi),
        limits: sampleSiteSupplyLimits,
        submitted: 4,
        approved: 2,
      },
    ],
  })

  if (reached) {
    const { projectId, tickOnce } = reached

    await fillScreens(
      database,
      {
        projectId,
        requestId,
        records: [
          {
            by: kojoAntwi,
            toolId: CONTROL_LIMITS,
            values: sampleControlLimits,
          },
          // With the four tags the sheet has in no list, so CHK-05 fails.
          instrumentRecord(kojoAntwi, sampleInstruments),
          {
            by: kojoAntwi,
            toolId: HAZOP_MATRIX,
            values: sampleHazop,
          },
          {
            by: kojoAntwi,
            toolId: SAFETY_CLOSURE,
            values: sampleSafetyClosure,
          },
        ],
      },
      idOf
    )
    await tickOnce("03E", ["REL-01", "REL-02", "REL-03", "REL-04"])
  }
}

export const controlledLine: Sample = {
  people: [kojoAntwi],
  workspaces: [
    {
      name: workspace,
      plan: "academy_free",
      owner: kojoAntwi,
      members: [],
    },
  ],
  project: {
    requestId,
    name: "Cassava Flour Line with Controls",
    serviceTrack: "AC-PR-B",
    workspace,
    team: [{ person: kojoAntwi, role: "PL" }],
    leaderAlso: ["DE", "AN", "CA", "TE"],
    details: {
      problemStatement:
        "Farmers around Techiman lose fresh cassava roots within days of the harvest. The machines of a line that turns 1,000 kg of roots an hour into dry flour are chosen. Decide how the line is controlled, and show that its dryer cannot start a fire.",
      academicLevel: "final_year_capstone",
      defenceDate: "2027-04-26",
      durationWeeks: 16,
      output: "new_line",
    },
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
    calendarDaysAgo: 11,
    askedDaysAgo: 12,
  },
  screens: [{ requestId, records: linePhaseRecords(kojoAntwi) }],
  reviews: [
    {
      requestId,
      limits: [],
      releasedBy: kojoAntwi,
      submitted: {
        signatures: signers.map((role) => ({ by: kojoAntwi, role })),
        by: kojoAntwi,
        daysAgo: 9,
      },
      approved: { by: mensahBonsu, daysAgo: 7 },
    },
  ],
  more: reachControls,
  previews: [
    {
      screen: "Control & Limits (RDP-430)",
      loginAs: kojoAntwi.email,
      path: `/projects/<the id of ${requestId}, from its tile>/tools/03E-P5.1`,
      expect:
        'P5.1 Control & Limits, first under Controls and hazards. CTL-01 to CTL-08, all Yes under Limit Defined?, with Limits defined "8 of 8" and Variables with SIS 6; INT-01 to INT-05, all verified, with Interlocks verified "5 of 5" and Interlocks with SIS 4. A High Alarm of 170 on CTL-05 says "Limits must rise from low trip to low alarm, target, high alarm and high trip." under High-High Trip, and Limit Defined? says No at once. With High-High Trip emptied it says "Add a low or a high trip."; a Low-Low Trip of 100 in its place, with High Alarm 150, shows Yes. Removing a row asks first, and a new one is CTL-09. Export PDF has both tables. Check light, dark, the keyboard alone and 375px, where each row is a card. Reset the database afterwards.',
    },
    {
      screen: "The checks of Controls and hazards (RDP-430)",
      loginAs: kojoAntwi.email,
      path: `/projects/<the id of ${requestId}>/phases/03E`,
      expect:
        'P5 Controls and hazards, Open, PG-5, with four screens (P5.1 to P5.4). CHK-01 Passed ("8 of 8"), CHK-02 Passed ("5 of 5"), CHK-03 ("12 of 12, 8 of 8 variables measured"), CHK-04 ("2 sheets, 10 of 10 machines"), CHK-06 ("12 active, 40 spare"), CHK-07 ("0 left, 8 of 8 closed") and CHK-08 ("6 of 6 verified, 5 of 5 hazards covered") Passed; CHK-05 Failed, "Named, but not in the index: IT-401 (INT-03, HAZ-03), HS-002 (INT-04), HS-003 (INT-04), HS-004 (INT-04)."; REL-01 to REL-04 on Checked, and nobody signed. Adding IT-401 (AI) and HS-002 to HS-004 (DI) on P5.2 and on the P&ID sheets makes all eight checks pass, then Kojo signs CA, AN and PL and submits; as supervisor.cl3@university.example approving locks P5 and opens P6. Reset the database afterwards.',
    },
    {
      screen: "Instrument & P&ID (RDP-431)",
      loginAs: kojoAntwi.email,
      path: `/projects/<the id of ${requestId}>/tools/03E-P5.2`,
      expect:
        'P5.2 Instrument & P&ID, second under Controls and hazards. INS-01 to INS-12, all Yes under In P&ID?; PID-01 and PID-02 with a drawing each; AI 9 active, 2 spare, 11 in all, 77.8%, and Pass for all four types. Totals: "12 of 12" twice, 12, 52 and "40, 333.3%". Under Tags that do not match only Named elsewhere, not in the index: "IT-401 (INT-03, HAZ-03), HS-002 (INT-04), HS-003 (INT-04), HS-004 (INT-04)". TT-702 changed to TT-703 shows No under In P&ID? at once, with TT-703 and TT-702 in the first two lines. AI with 10 channels, or with UPS on No, shows Add Spare. EQ-06 taken off PID-02 is under Machines on no P&ID. Export PDF has the drawings. Check light, dark, the keyboard alone and 375px, where each row is a card. Reset the database afterwards.',
    },
    {
      screen: "HAZOP Risk Matrix (RDP-432)",
      loginAs: kojoAntwi.email,
      path: `/projects/<the id of ${requestId}>/tools/03E-P5.3`,
      expect:
        'P5.3 HAZOP Risk Matrix, third under Controls and hazards. Read-only Risk scoring reference (1–4 Low to 15–25 Critical), then HAZ-01 to HAZ-08, all Closed, with initial risks 9, 15, 12, 8, 15, 10, 9, 12 and residual risks 2, 5, 3, 3, 4, 4, 2, 4 (no red rows). Totals: Hazards 8, High or critical at first 5, High or critical left 0, Highest severity left 5, Not closed 0. Setting Res L of HAZ-05 to 3 shows 12, High, a red row, High or critical left 1 and "This risk is still High or Critical. Reduce it to 9 or less before you close it." at Status; CHK-07 then names HAZ-05 (12). Setting Res L of HAZ-05 to 4 says "A safeguard cannot make it worse. Pick at most the initial likelihood." Setting HAZ-06 to In Review makes CHK-07 say "Not closed: HAZ-06." Export PDF holds both tables and worked-out cells. Check light, dark, the keyboard alone and 375px, where each row is a card. Reset the database afterwards.',
    },
    {
      screen: "Safety Closure & SIS (RDP-432)",
      loginAs: kojoAntwi.email,
      path: `/projects/<the id of ${requestId}>/tools/03E-P5.4`,
      expect:
        'P5.4 Safety Closure & SIS, fourth under Controls and hazards. SIS-01 to SIS-06, all Yes and Verified; Totals: On the P&ID "6 of 6", Verified "6 of 6", High or critical hazards with no verified layer "None". Phase summary: Control & Limits Passed, ISA-5.1 & PLC I/O ("12 tags, 4 do not match, 333.3% spare channels") Not yet in red, HAZOP Risk Matrix Passed, SIS & P&ID Feedback Passed. Setting SIS-06 to Pending lists "HAZ-03, HAZ-08" as uncovered and CHK-08 names SIS-06 and both hazards. Changing PT-501 on P5.2 marks PT-501 in SIS-05 as not one of the options after reload. Export PDF holds both tables and worked-out cells. Check light, dark, the keyboard alone and 375px, where each row is a card. Reset the database afterwards.',
    },
    {
      screen:
        "HAZOP Risk Matrix and Safety Closure & SIS, as the supervisor (RDP-432)",
      loginAs: mensahBonsu.email,
      path: `/projects/<the id of ${requestId}>/tools/03E-P5.3`,
      expect:
        "Both P5.3 and P5.4 read as text with nothing to type in, a row such as HAZ-05 or SIS-02 takes a comment, and on the phase page there is no way to waive a high residual risk. On Limits, pressing Change beside Spare PLC channels opens 'Change spare PLC channels'.",
    },
    {
      screen: "Instrument & P&ID, as the supervisor (RDP-431)",
      loginAs: mensahBonsu.email,
      path: `/projects/<the id of ${requestId}>/tools/03E-P5.2`,
      expect:
        'The same sheet as text, with nothing to type in but a comment, which a row of each table takes, such as INS-08. On Limits, Spare PLC channels is 20 % and Used in names "CHK-06 Enough spare PLC channels, on backup power". At 100 AI needs 18 channels and CHK-06 says "Not enough channels: AI." Set it back to 20.',
    },
    {
      screen: "Control & Limits, as the supervisor (RDP-430)",
      loginAs: mensahBonsu.email,
      path: `/projects/<the id of ${requestId}>/tools/03E-P5.1`,
      expect:
        "The same sheet as text, with nothing to type in but a comment, which a row of each table takes, and no Add row or Remove button. As student.lead@university.example the address says Page not found.",
    },
  ],
}
