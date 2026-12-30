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
import {
  factoryLayoutRecords,
  sampleTargetThroughput,
} from "../seed-factory-layout"
import { fillScreens } from "../seed-screens"
import { standardWorkRecords } from "../seed-standard-work"
import type { IdOf } from "../seed-supervisors"
import type { Sample } from "./sample"

// A team that writes down how its line must be run, the sample of workbook 03G. Its P3 to
// P6 have the sheets' answers, submitted and approved.

const esiTetteh: SeedPerson = {
  name: "Esi Tetteh",
  email: "instructions.lead@university.example",
  details: atKnust("student", "+233 27 451 4510"),
}

const requestId = "IGA-2026-451"

const workspace = "Flour Line Instructions Team 2026"

const signers: SigningRole[] = ["PL", "DE", "AN"]

// Hands in P4 to P6 and has them approved, then fills in P7 with nobody signed.
async function reachStandardWork(
  database: Database,
  idOf: IdOf
): Promise<void> {
  const reached = await handInPhases(database, idOf, {
    requestId,
    serviceTrack: "AC-PR-B",
    leader: esiTetteh,
    supervisor: mensahBonsu,
    phases: [
      {
        workbook: "03D",
        roles: signers,
        records: equipmentPhaseRecords(esiTetteh),
        limits: sampleSiteSupplyLimits,
        submitted: 7,
        approved: 6,
      },
      {
        workbook: "03E",
        roles: ["PL", "AN", "CA"],
        records: controlPhaseRecords(esiTetteh),
        submitted: 5,
        approved: 4,
      },
      {
        workbook: "03F",
        roles: ["PL", "AN", "CA"],
        records: factoryLayoutRecords(esiTetteh),
        limits: [sampleTargetThroughput],
        submitted: 3,
        approved: 2,
      },
    ],
  })

  if (reached) {
    const { projectId, tickOnce } = reached

    await fillScreens(
      database,
      { projectId, requestId, records: standardWorkRecords(esiTetteh) },
      idOf
    )
    await tickOnce("03G", ["REL-01", "REL-02", "REL-03", "REL-04", "REL-05"])
  }
}

export const instructedLine: Sample = {
  people: [esiTetteh],
  workspaces: [
    {
      name: workspace,
      plan: "academy_free",
      owner: esiTetteh,
      members: [],
    },
  ],
  project: {
    requestId,
    name: "Cassava Flour Line with Work Instructions",
    serviceTrack: "AC-PR-B",
    workspace,
    team: [{ person: esiTetteh, role: "PL" }],
    leaderAlso: ["DE", "AN", "CA", "TE"],
    details: {
      problemStatement:
        "A cassava flour line near Techiman is designed, controlled and laid out, but its operators have never run it. Write down what they do in which order, at which settings and with which protection, and how each machine is locked before anyone opens it.",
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
  screens: [{ requestId, records: linePhaseRecords(esiTetteh) }],
  reviews: [
    {
      requestId,
      limits: [],
      releasedBy: esiTetteh,
      submitted: {
        signatures: signers.map((role) => ({ by: esiTetteh, role })),
        by: esiTetteh,
        daysAgo: 9,
      },
      approved: { by: mensahBonsu, daysAgo: 7 },
    },
  ],
  more: reachStandardWork,
  previews: [
    {
      screen: "Scope & TWI Breakdown (RDP-451)",
      loginAs: esiTetteh.email,
      path: `/projects/<the id of ${requestId}, from its tile>/tools/03G-P7.1`,
      expect:
        'P7.1 Scope & TWI Breakdown, first under Standard work. SOP-01 to SOP-05, all Yes under SOP Defined?, with SOPs defined "5 of 5"; SOP-05 has no equipment, as it is for the whole line. TWI-01 to TWI-10 with Steps with a visual reference "10 of 10" and Total standard time 45. Std Time of TWI-01 at 4.5 shows 46 at once; at 0 it says "Must be more than 0". Move TWI-02 up and it keeps its ID. A new SOP is SOP-06, shows "-" under SOP Defined? until something is written in it, and can be picked under SOP Ref once it has a name. Export PDF has both tables. Check light, dark, the keyboard alone and 375px, where each row is a card. Reset the database afterwards.',
    },
    {
      screen: "Params PPE & LOTO (RDP-451)",
      loginAs: esiTetteh.email,
      path: `/projects/<the id of ${requestId}>/tools/03G-P7.2`,
      expect:
        'P7.2 Params PPE & LOTO, second under Standard work. PRM-01 to PRM-08 on P5 and PRM-09 to PRM-11 on Own limits; PRM-05 shows 140 °C and "130 to 150 °C", with "-" under Target, and PRM-04 "At most 200 bar". Parameters complete "11 of 11", P5 limits used "8 of 8". Lowest Allowed of PRM-09 at 95 says "The target must lie within the allowed range."; with both limits empty Highest Allowed says "Add the lowest or the highest allowed." SAF-01 to SAF-06, all Yes, with "6 of 6" and Open gaps 0; HAZOP Ref emptied says "Pick the hazard of P5 it guards against." Then the drawing of a breaker with a padlock and a tag. Export PDF has the drawing. Check light, dark, the keyboard alone and 375px, where each row is a card. Reset the database afterwards.',
    },
    {
      screen: "SOP Review & Release (RDP-451)",
      loginAs: esiTetteh.email,
      path: `/projects/<the id of ${requestId}>/tools/03G-P7.3`,
      expect:
        'P7.3 SOP Review & Release, third under Standard work. REV-01 to REV-04, all Closed, with Corrections closed "4 of 4" and Open corrections 0; then one row for each SOP of P7.1, with no Add row, all Yes three times, and SOPs issued "5 of 5". REV-02 on Open says "SOP-03 still has an open correction." under Issued? of SOP-03 at once. With SAF-02 on No on P7.2, SOP-02 shows No under LOTO & PPE Synced? and says "Finish its lock-out, PPE and visuals first." A sixth SOP on P7.1 is a new row here. Export PDF has both tables. Check light, dark, the keyboard alone and 375px, where each row is a card. Reset the database afterwards.',
    },
    {
      screen: "The checks of Standard work (RDP-451)",
      loginAs: esiTetteh.email,
      path: `/projects/<the id of ${requestId}>/phases/03G`,
      expect:
        'P7 Standard work, Open, PG-7, with three screens and Nothing missing. CHK-01 "5 of 5", CHK-02 "10 of 10, 45 min", CHK-03 "11 of 11, P5 limits 8 of 8", CHK-04 "6 of 6", CHK-05 "4 of 4" and CHK-06 "5 of 5", all Passed; REL-01 to REL-05 on Checked, and nobody signed. With PRM-03 removed CHK-03 says "Not used from P5: CTL-03." With SAF-02 on No CHK-04 says "Not verified: SAF-02." and CHK-06 "PPE and lock-out not verified: SOP-02." With the canvas emptied the phase cannot be submitted. As the sample is, Esi signs three times and submits, and the supervisor approves, which opens P8. Reset the database afterwards.',
    },
    {
      screen: "Standard work, as the supervisor (RDP-451)",
      loginAs: mensahBonsu.email,
      path: `/projects/<the id of ${requestId}>/tools/03G-P7.1`,
      expect:
        'All three screens as text, with nothing to type in but a comment, which a row of each table takes, such as SOP-03, TWI-05, PRM-05, SAF-04, REV-02 and the release of SOP-02. On Limits, Minimum TWI steps is 8, used in "CHK-02 Work steps complete with visuals", and takes whole numbers from 1 to 50. At 12, CHK-02 says "Only 10 of 12 steps are complete." Set it back to 8. Minimum walkthrough reviews is 1. As student.lead@university.example the address says Page not found.',
    },
    {
      screen: "Standard work of an existing line (RDP-451)",
      loginAs: mensahBonsu.email,
      path: "/projects/<the id of IGA-2026-440>/phases/03F",
      expect:
        'As plant.lead@university.example sign P6 three times and submit, then approve it here: P7 opens. As the leader, Equipment on P7.1 offers the stations WS-01 to WS-05. On P7.2, P5 under Limits From says "This project has no P5. Choose Own limits.", HAZOP Ref may stay empty, and P5 limits used says "-". Reset the database afterwards.',
    },
  ],
}
