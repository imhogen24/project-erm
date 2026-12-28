import type { Database } from "@/db"
import type { SigningRole } from "@/lib/phase-signers"
import { CONTROL_LIMITS } from "@/lib/tool-id"

import { handInPhases } from "../hand-in-phases"
import { sampleControlLimits } from "../seed-controls"
import { atKnust, mensahBonsu, type SeedPerson } from "../seed-data"
import { linePhaseRecords } from "../seed-energy-balance"
import {
  equipmentPhaseRecords,
  sampleSiteSupplyLimits,
} from "../seed-equipment"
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
        ],
      },
      idOf
    )
    await tickOnce("03E", ["REL-01", "REL-02", "REL-03"])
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
        'P5 Controls and hazards, Open, PG-5. CHK-01 Passed ("8 of 8") and CHK-02 Passed ("5 of 5"); CHK-03 ("12 of 12, 8 of 8 variables measured"), CHK-04 ("2 sheets, 10 of 10 machines") and CHK-06 ("12 active, 40 spare") Passed; CHK-05 Failed, "Named, but not in the index: IT-401 (INT-03), HS-002 (INT-04), HS-003 (INT-04), HS-004 (INT-04)."; REL-01 to REL-03 on Yes, and nobody signed. With INT-04 on No, CHK-02 says "Not verified: INT-04." With wrong limits on CTL-05, CHK-01 says "Limits not complete: CTL-05." Reset the database afterwards.',
    },
    {
      screen: "Instrument & P&ID (RDP-431)",
      loginAs: kojoAntwi.email,
      path: `/projects/<the id of ${requestId}>/tools/03E-P5.2`,
      expect:
        'P5.2 Instrument & P&ID, second under Controls and hazards. INS-01 to INS-12, all Yes under In P&ID?; PID-01 and PID-02 with a drawing each; AI 9 active, 2 spare, 11 in all, 77.8%, and Pass for all four types. Totals: "12 of 12" twice, 12, 52 and "40, 333.3%". Under Tags that do not match only Named elsewhere, not in the index: "IT-401 (INT-03), HS-002 (INT-04), HS-003 (INT-04), HS-004 (INT-04)". TT-702 changed to TT-703 shows No under In P&ID? at once, with TT-703 and TT-702 in the first two lines. AI with 10 channels, or with UPS on No, shows Add Spare. EQ-06 taken off PID-02 is under Machines on no P&ID. Export PDF has the drawings. Check light, dark, the keyboard alone and 375px, where each row is a card. Reset the database afterwards.',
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
