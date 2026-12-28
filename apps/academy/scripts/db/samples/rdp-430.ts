import type { Database } from "@/db"
import type { SigningRole } from "@/lib/phase-signers"

import { handInPhases } from "../hand-in-phases"
import { controlPhaseRecords } from "../seed-controls"
import { atKnust, mensahBonsu, type SeedPerson } from "../seed-data"
import { linePhaseRecords } from "../seed-energy-balance"
import {
  equipmentPhaseRecords,
  sampleSiteSupplyLimits,
} from "../seed-equipment"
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
      { projectId, requestId, records: controlPhaseRecords(kojoAntwi) },
      idOf
    )
    await tickOnce("03E", ["REL-01"])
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
        'P5 Controls and hazards, Open, PG-5. CHK-01 Passed ("8 of 8") and CHK-02 Passed ("5 of 5"); REL-01 on Yes, and nobody signed. With INT-04 on No, CHK-02 says "Not verified: INT-04." With wrong limits on CTL-05, CHK-01 says "Limits not complete: CTL-05." Reset the database afterwards.',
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
