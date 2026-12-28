import type { Database } from "@/db"
import { BUILD_SAFETY, PROTO_KIT, TEST_VS_SPEC } from "@/lib/tool-id"
import { sampleChoiceSettled } from "@/samples/concept-choice"
import {
  sampleBuildSafety,
  sampleProtoKit,
  sampleTestsPlanned,
} from "@/samples/prototype"

import { handPhases, type HandedPhase } from "../hand-phases"
import {
  conceptSigners,
  layoutRecords,
  layoutSigners,
  partsRecords,
  partsSigners,
  prototypeCap,
  prototypeRecords,
  simulationRecords,
  withTestedSpecs,
} from "../peeler-answers"
import {
  atKnust,
  firstPhase,
  limitsSetBy,
  mensahBonsu,
  secondPhase,
  type SeedPerson,
} from "../seed-data"
import { fillScreens } from "../seed-screens"
import type { IdOf } from "../seed-supervisors"
import type { Sample } from "./sample"

// A project in its sixth phase (Prototype and tests), whose first five phases hold the
// answers of Cassava Peeler Ready for the Workshop with everything passed and approved
// through the app's own steps. P6.1 Proto Plan & Kit and P6.2 Build & Safety are filled
// in from the sheet 02F: the emergency stop is still being wired, and one deviation is
// open. Its Master Design Spec has the two rows a prototype is tested against, and the
// tests of P6.3 are planned, as its results are locked.

const requestId = "IGA-2026-437"

const kojoAsante: SeedPerson = {
  name: "Kojo Asante",
  email: "prototype.lead@university.example",
  details: atKnust("student", "+233 24 437 4370"),
}

const FIRST = { submitted: 25, approved: 23 } as const

const handed: HandedPhase[] = [
  {
    workbook: "02B",
    roles: conceptSigners,
    // Filled in as `nextScreens`.
    records: [],
    submitted: 20,
    approved: 18,
  },
  {
    workbook: "02C",
    roles: layoutSigners,
    records: layoutRecords(kojoAsante),
    submitted: 15,
    approved: 13,
  },
  {
    workbook: "02D",
    roles: conceptSigners,
    records: simulationRecords(kojoAsante),
    submitted: 10,
    approved: 8,
  },
  {
    workbook: "02E",
    roles: partsSigners,
    records: partsRecords(kojoAsante),
    submitted: 5,
    approved: 3,
  },
]

// Hands in phases 2 to 5 and has them approved, then fills in the three screens of the
// sixth. Safe to run again.
async function reachPrototype(database: Database, idOf: IdOf): Promise<void> {
  const reached = await handPhases(database, idOf, {
    requestId,
    student: kojoAsante,
    supervisor: mensahBonsu,
    phases: handed,
  })

  if (reached) {
    await fillScreens(
      database,
      {
        projectId: reached.projectId,
        requestId,
        records: prototypeRecords(kojoAsante, {
          kit: sampleProtoKit,
          safety: sampleBuildSafety,
          tests: sampleTestsPlanned,
          hasPhotos: false,
        }),
      },
      idOf
    )
  }
}

const screenPath = (toolId: string) =>
  `/projects/<the id of ${requestId}, from its tile>/tools/${toolId}`

export const prototypeSample: Sample = {
  people: [kojoAsante],
  workspaces: [
    {
      name: "Peeler Workshop Team 2026",
      plan: "academy_free",
      owner: kojoAsante,
      members: [],
    },
  ],
  project: {
    requestId,
    name: "Cassava Peeler in the Workshop",
    serviceTrack: "AC-PD",
    workspace: "Peeler Workshop Team 2026",
    team: [{ person: kojoAsante, role: "PL" }],
    leaderAlso: ["DE", "AN", "CA", "TE"],
    details: {
      problemStatement:
        "Small processors peel cassava by hand and grate it on an open drum, which is slow and cuts fingers. Build a guarded peeler and grater, and prove that it is safe and does what its specification says.",
      academicLevel: "final_year_capstone",
      defenceDate: "2027-04-26",
      durationWeeks: 16,
      output: "machine",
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
    calendarDaysAgo: 27,
    askedDaysAgo: 28,
  },
  screens: [
    { requestId, records: withTestedSpecs(firstPhase(kojoAsante, kojoAsante)) },
  ],
  reviews: [
    {
      requestId,
      limits: [...limitsSetBy(mensahBonsu), prototypeCap],
      releasedBy: kojoAsante,
      submitted: {
        signatures: conceptSigners.map((role) => ({ by: kojoAsante, role })),
        by: kojoAsante,
        daysAgo: FIRST.submitted,
      },
      approved: { by: mensahBonsu, daysAgo: FIRST.approved },
    },
  ],
  nextScreens: [
    { requestId, records: secondPhase(kojoAsante, sampleChoiceSettled) },
  ],
  more: reachPrototype,
  previews: [
    {
      screen: "Proto Plan & Kit (RDP-437)",
      loginAs: kojoAsante.email,
      path: screenPath(PROTO_KIT),
      expect:
        'Prototype and tests in the menu holds Checks and sign-off, Proto Plan & Kit, Build & Safety and Test vs Spec & ECO. 6 kits (SRC-01 to SRC-06) with None under Parts in no kit, and Kit totals: Certified "6 of 6", Kitted "6 of 6", Pieces 6, Estimated cost GHS 4,280, Prototype budget cap GHS 4,500, Left in the prototype budget "GHS 220 left". 6 steps (TRV-01 to TRV-06) that Move up and Move down put in another order, with Files ready "6 of 6", Steps complete "5 of 6", Estimated hours 39, Actual hours 41, Maximum build hours 50 and Hours left "9 h left". The motor kit SRC-04 at 1,201 shows "GHS 1 over" in red at once, at 1,200 "0 left". Taking BOM-18 out of SRC-06 lists it under Parts in no kit. A Proto Qty of 1.5 says "Enter a whole number.", 0 "Enter a number above 0." TRV-06 with DXF/STEP OK? on No says "The drawing files must be ready before this step starts." As supervisor.cl3@university.example there is nothing to type in. Check light, dark, the keyboard alone and 375px, where each row is a card. Reset the database afterwards.',
    },
    {
      screen: "Build & Safety (RDP-437)",
      loginAs: kojoAsante.email,
      path: screenPath(BUILD_SAFETY),
      expect:
        'Yes to "Does the machine differ from its drawings anywhere?", 5 deviations (DEV-01 to DEV-05) with Deviations 5, In the CAD "4 of 5" and Open deviations 1, then 5 safety checks (FIT-01 to FIT-05), all Cleared. Power-on clearance: Safety checks passed "5 of 5", Build steps complete "5 of 6", Open major or critical deviations 1 and Power-on "Hold power-on" in red. With TRV-06 on Complete on P6.1, and DEV-02 on Yes and Closed here, it says "Cleared for powered test". FIT-02 on Fail turns its row red with Hold, and holds the power again. DEV-02 on Closed while the CAD is Pending says "The CAD must show this change before it is closed." No to the question says "The log below has a deviation." and Yes with no rows "Add the deviation below." Under it is the drawing Prototype build and safety photos, which takes a picture and opens again. As supervisor.cl3@university.example there is nothing to type in, and each row takes comments. Check light, dark, the keyboard alone and 375px. Reset the database afterwards.',
    },
    {
      screen: "Test vs Spec & ECO, on hold (RDP-438)",
      loginAs: kojoAsante.email,
      path: screenPath(TEST_VS_SPEC),
      expect:
        'Power-on says "Hold power-on. Not complete: TRV-06. Not closed: DEV-02." in red. 6 planned tests (TST-01 to TST-06) with their Target Limit, such as "At least 150 kg/hr" for TST-02. Was It Run?, Measured Result, Result in Words and Meets the Target? cannot be typed in; every other cell can. Every Test Result is Pending, Passed "0 of 6", and Specifications in no test is under the table. With TRV-06 on Complete on P6.1, and DEV-02 on Yes and Closed on P6.2, it says "Cleared for powered test" and the results can be typed: TST-02 on Run with 168 is Pass, with 149.9 Fail. Then set FIT-02 to Fail in a second window and type a result in the first: "Not saved. The machine is not cleared for powered test. Finish P6.1 and P6.2 first." TST-04 on Performance says "A test of a safety specification is a safety test." Change orders and re-tests is empty, and takes rows while the machine is on hold. The canvas takes a picture and opens again. As supervisor.cl3@university.example there is nothing to type in, and each row takes comments. Check light, dark, the keyboard alone and 375px, where each row is a card. Reset the database afterwards.',
    },
    {
      screen: "The checks of the sixth phase (RDP-437)",
      loginAs: kojoAsante.email,
      path: `/projects/<the id of ${requestId}>/phases/02F`,
      expect:
        'P6 Prototype and tests, Open. G-6.1 Passed ("GHS 4,280", "220 below the cap"), G-6.2 Passed ("6 of 6"), G-6.3 Failed ("5 of 6", "Not complete: TRV-06."), G-6.4 Passed ("41 h", "9 below the maximum"), G-6.5 Failed ("4 of 5", "Not closed: DEV-02.") and G-6.6 Passed ("5 of 5"). G-6.7 and G-6.8 Failed ("0 of 6"), as nothing was tested yet. G-6.9 Passed ("0 open") and G-6.10 Passed ("None"), as there are no change orders. As supervisor.cl3@university.example, the page Limits has Prototype budget cap (4,500 GHS) and Maximum build hours (50 h). A maximum of 40 fails G-6.4 with "The build took 41 h, 1 h over the maximum. Ask your supervisor to raise it."; set it back to 50. Check light, dark, the keyboard alone and 375px. Reset the database afterwards.',
    },
  ],
}
