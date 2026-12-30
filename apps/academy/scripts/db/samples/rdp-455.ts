import type { Database } from "@/db"
import {
  POC_EVAL,
  PRE_TRIAL,
  PROOF_AND_BOUNDARY,
  RIG_AND_BOM,
  TRIAL_LOG,
} from "@/lib/tool-id"

import { handInPhases } from "../hand-in-phases"
import { beforePlan, reachExperiments, screensAs } from "../reach-experiments"
import { atKnust, mensahBonsu, type SeedPerson } from "../seed-data"
import {
  sampleEval,
  sampleInspection,
  sampleProof,
  sampleRig,
  sampleTrials,
} from "../seed-proof"
import { fillScreens } from "../seed-screens"
import type { IdOf } from "../seed-supervisors"
import { benchmarkSample } from "./rdp-433"
import type { Sample } from "./sample"

// A research team in its seventh phase, the sample of workbook 04G. Its first six phases
// have the answers of IGA-2026-442, submitted and approved. Its rig is built and inspected,
// and may be switched on.

const yaaOforiwaa: SeedPerson = {
  name: "Yaa Oforiwaa",
  email: "proof.lead@university.example",
  details: atKnust("student", "+233 24 455 4550"),
}

const by = yaaOforiwaa

const requestId = "IGA-2026-455"

const workspace = "Bench Dryer Team 2026"

// The tests ended the day after the plan was approved.
const afterPlan = (days: number) => Math.max(0, beforePlan(-days))

async function reachProof(database: Database, idOf: IdOf): Promise<void> {
  await reachExperiments(database, idOf, { requestId, by })

  const reached = await handInPhases(database, idOf, {
    requestId,
    serviceTrack: "AC-RD",
    leader: by,
    supervisor: mensahBonsu,
    phases: [
      {
        workbook: "04F",
        roles: ["DE", "AN", "TE"],
        // Filled in already.
        records: [],
        limits: [
          {
            limit: "max_poc_budget",
            value: "12500",
            reason: "What the department pays for the bench rig.",
          },
        ],
        submitted: afterPlan(2),
        approved: afterPlan(4),
      },
    ],
  })

  if (!reached) {
    return
  }

  await fillScreens(
    database,
    {
      projectId: reached.projectId,
      requestId,
      records: [
        { by, toolId: PROOF_AND_BOUNDARY, values: sampleProof },
        {
          by,
          toolId: RIG_AND_BOM,
          values: sampleRig,
          drawings: [{ field: "schematic", picture: "bench-dryer-schematic" }],
        },
        {
          by,
          toolId: PRE_TRIAL,
          values: sampleInspection,
          drawings: [{ field: "rigPhotos", picture: "bench-dryer-inspection" }],
        },
        { by, toolId: TRIAL_LOG, values: sampleTrials },
        { by, toolId: POC_EVAL, values: sampleEval },
      ],
    },
    idOf
  )
  await reached.tickOnce("04G", [
    "REL-01",
    "REL-02",
    "REL-03",
    "REL-04",
    "REL-05",
  ])
}

const screen = (toolId: string) =>
  `/projects/<the id of ${requestId}>/tools/${toolId}`

export const proofSample: Sample = {
  people: [yaaOforiwaa],
  workspaces: [
    { name: workspace, plan: "academy_free", owner: yaaOforiwaa, members: [] },
  ],
  project: {
    requestId,
    name: "Bench-top Cassava Flash Dryer",
    serviceTrack: "AC-RD",
    workspace,
    team: [{ person: yaaOforiwaa, role: "PL" }],
    leaderAlso: ["DE", "AN", "TE"],
    details: {
      problemStatement:
        "Tests on a pilot dryer support drying cassava mash to 12% moisture with solar heat and a biomass gasifier, but nobody has shown that the heater, the gasifier, the heat exchanger and the feeder work together. Show it on a small rig before a prototype is designed.",
      academicLevel: "final_year_capstone",
      defenceDate: "2027-05-28",
      durationWeeks: 20,
      output: "research",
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
    calendarDaysAgo: beforePlan(25),
    askedDaysAgo: beforePlan(26),
  },
  screens: screensAs({ requestId, by }, benchmarkSample.screens),
  reviews: [
    {
      requestId,
      limits: [
        {
          by: mensahBonsu,
          limit: "capex_ceiling",
          value: "265000",
          reason: "The most the cooperative can finance.",
        },
      ],
      releasedBy: by,
      submitted: {
        signatures: (["PL", "DE", "AN"] as const).map((role) => ({ by, role })),
        by,
        daysAgo: beforePlan(23),
      },
      approved: { by: mensahBonsu, daysAgo: beforePlan(21) },
    },
  ],
  nextScreens: screensAs({ requestId, by }, benchmarkSample.nextScreens),
  more: reachProof,
  previews: [
    {
      screen: "Proof & Boundary (RDP-455)",
      loginAs: by.email,
      path: `/projects/<the id of ${requestId}, from its tile>/tools/${PROOF_AND_BOUNDARY}`,
      expect:
        'Proof of concept in the menu holds Checks and sign-off, Proof & Boundary, Arch & PoC BOM and Pre-Trial Inspection. BND-P01 to BND-P05 on Locked, then Boundaries locked 5 of 5 and Creep flags 0. DEM-01 to DEM-05, each a card on Yes, then Criteria locked 5 of 5. Linked 04E/04F Ref offers GAP-F01 to GAP-F04 and EXP-01 to EXP-04. Scope Creep? of BND-P03 on Yes turns its row red and shows 1 flag. Target Value of DEM-02 on 13 says "The target does not meet its own limit." and Up To of DEM-01 on 130 says "This must be more than the first number." Check light, dark, the keyboard alone and 375px. Reset the database afterwards.',
    },
    {
      screen: "Arch & PoC BOM (RDP-455)",
      loginAs: by.email,
      path: screen(RIG_AND_BOM),
      expect:
        'ARC-01 to ARC-05 and Subsystems ready 5 of 5, then POC-01 to POC-08, Items procured 8 of 8, Total PoC cost GHS 11,800, Budget cap GHS 12,500 and Left under the cap GHS 700 left. The schematic opens large and again with Edit. The unit cost of POC-01 on 2551 shows "GHS 1 over" in red. Target TRL of ARC-01 on 5 says "A bench-top rig shows at most TRL 4.", on 2 "The target cannot be below the entry TRL." Check light, dark, the keyboard alone and 375px. Reset the database afterwards.',
    },
    {
      screen: "Pre-Trial Inspection (RDP-455)",
      loginAs: by.email,
      path: screen(PRE_TRIAL),
      expect:
        'INSP-01 to INSP-06, each Cleared, then Inspections cleared 6 of 6 and Trials "Cleared for trials". INSP-03 on Pending shows Hold, 5 of 6 and "Hold trial execution. Not cleared: INSP-03." at once. Insp Date of INSP-04 on 30 Sep 2026 says "INS-03 was not calibrated on this day.", and without its instruments "Pick the instruments that were checked." DEM-02 on No on P7.1 shows "Not locked: DEM-02." here. Check light, dark, the keyboard alone and 375px. Reset the database afterwards.',
    },
    {
      screen: "Trial Execution Log (RDP-456)",
      loginAs: by.email,
      path: screen(TRIAL_LOG),
      expect:
        'Trials "Cleared for trials", INP-01 Solar In and INP-02 Biomass In, TRL-01 to TRL-06 all Pass, Inputs set, Readings with average air temp 139.62 and highest moisture 12.2, Trial readings against limits chart (DEM-01 shows Lowest allowed 135 and Highest allowed 145; DEM-02 shows only Highest allowed 12.5 with no Lowest allowed in the legend), Passed 6 of 6, Failed 0, Not run 0, and ISS-P01 to ISS-P03 all Closed (Issues closed 3 of 3, Open issues 0, Most allowed 0). Changing DEM-02 of TRL-04 to 12.6 turns TRL-04 to Fail and 5 of 6; 12.5 is Pass. Check light, dark, the keyboard alone and 375px. Reset the database afterwards.',
    },
    {
      screen: "PoC Eval & RG-7 (RDP-456)",
      loginAs: by.email,
      path: screen(POC_EVAL),
      expect:
        'EVL-01 to EVL-05 all at Target TRL 4, Achieved TRL 4 and Verified? Yes, Average TRL 4.0, Capabilities at target 5 of 5, and Executive summary with four lines all Passed. Achieved TRL 5 says "A bench-top rig shows at most TRL 4." Check light, dark, the keyboard alone and 375px. Reset the database afterwards.',
    },
    {
      screen: "The checks of the proof of concept (RDP-455, RDP-456)",
      loginAs: by.email,
      path: `/projects/<the id of ${requestId}>/phases/04G`,
      expect:
        "P7 Proof of concept, Open, RG-7, all five screens, CHK-01 to CHK-12 all Passed and REL-01 to REL-05 on Checked, ready for PL, DE and TE to sign and submit so the supervisor's approval opens P8. Reset the database afterwards.",
    },
    {
      screen: "The proof of concept, as the supervisor (RDP-455, RDP-456)",
      loginAs: mensahBonsu.email,
      path: screen(TRIAL_LOG),
      expect:
        "All five screens as text, with comments and nothing to type in. On the page Limits, Maximum PoC budget is GHS 12,500, Minimum trial runs is 5, Maximum open issues is 0 (may be set to 2 and back to 0), and Target exit TRL is 4. Reset the database afterwards.",
    },
  ],
}
