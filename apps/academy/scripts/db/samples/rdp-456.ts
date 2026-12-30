import type { Database } from "@/db"
import {
  POC_EVAL,
  PRE_TRIAL,
  PROOF_AND_BOUNDARY,
  RIG_AND_BOM,
  TRIAL_LOG,
} from "@/lib/tool-id"
import { explainTest } from "@/server/phases/explain-test"
import { explanationsOf } from "@/server/phases/test-explanations"

import { handInPhases } from "../hand-in-phases"
import { beforePlan, reachExperiments, screensAs } from "../reach-experiments"
import { atKnust, mensahBonsu, type SeedPerson } from "../seed-data"
import {
  sampleFailedEval,
  sampleFailedTrials,
  sampleInspection,
  sampleProof,
  sampleRig,
} from "../seed-proof"
import { fillScreens } from "../seed-screens"
import type { IdOf } from "../seed-supervisors"
import { benchmarkSample } from "./rdp-433"
import type { Sample } from "./sample"

// A research team in its seventh phase whose peak-feed trial (TRL-04) misses exit
// moisture (13.1% WB against At most 12.5% WB), with ISS-P02 open, EVL-01/02/04 at TRL 3,
// TRL-04 explained, all 5 releases ticked, nobody signed, and the target date passed so
// the team can sign and ask for a thesis-only pass.

const kofiBoateng: SeedPerson = {
  name: "Kofi Boateng",
  email: "trials.lead@university.example",
  details: atKnust("student", "+233 24 456 4560"),
}

const by = kofiBoateng

const requestId = "IGA-2026-456"

const workspace = "Flash Dryer Trials Team 2026"

const afterPlan = (days: number) => Math.max(0, beforePlan(-days))

export const FAILED_TRIAL_WHY =
  "At 38.5 kg/hr peak wet-mash feed, brief bridging in the auger chute thickened the mash clumps entering the flash tube, raising exit moisture to 13.1% WB above the 12.5% WB limit."

export const FAILED_TRIAL_NEXT =
  "Install a 15-degree PTFE liner strip in the auger chute and repeat TRL-04 to confirm exit moisture at or below 12.5% WB."

async function reachFailedProof(database: Database, idOf: IdOf): Promise<void> {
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
        { by, toolId: TRIAL_LOG, values: sampleFailedTrials },
        { by, toolId: POC_EVAL, values: sampleFailedEval },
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

  const at = { projectId: reached.projectId, workbook: "04G" as const }

  if ((await explanationsOf(database, at)).length === 0) {
    await explainTest({
      ctx: { database, actor: await idOf(by.email) },
      input: {
        ...at,
        testId: "TRL-04",
        why: FAILED_TRIAL_WHY,
        next: FAILED_TRIAL_NEXT,
      },
    })
  }
}

const screen = (toolId: string) =>
  `/projects/<the id of ${requestId}>/tools/${toolId}`

export const failedProofSample: Sample = {
  people: [kofiBoateng],
  workspaces: [
    { name: workspace, plan: "academy_free", owner: kofiBoateng, members: [] },
  ],
  project: {
    requestId,
    name: "Bench-top Flash Dryer with Moisture Failure",
    serviceTrack: "AC-RD",
    workspace,
    team: [{ person: kofiBoateng, role: "PL" }],
    leaderAlso: ["DE", "AN", "TE"],
    details: {
      problemStatement:
        "Show that the solar-biomass bench-top flash dryer reaches 12% moisture across steady and peak feed, and document peak-feed moisture limits if bridging prevents passing TRL-04 before the semester ends.",
      academicLevel: "final_year_capstone",
      defenceDate: "2026-12-28",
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
    // Starts in August 2026 so P7's target date has passed.
    proposedFrom: "2026-08-03",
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
  more: reachFailedProof,
  previews: [
    {
      screen: "Proof of concept with a failed trial (RDP-456)",
      loginAs: by.email,
      path: `/projects/<the id of ${requestId}, from its tile>/phases/04G`,
      expect:
        "P7 Proof of concept, Open, target date passed: CHK-08, CHK-10 and CHK-12 Failed, all other checks Passed, no screen has cell errors, REL-01 to REL-05 on Checked, and Failed tests lists TRL-04 with its explanation and next step. After signing PL, DE and TE, Submit for a thesis-only pass opens, and the supervisor's Open thesis only opens P8 with TRL-04 under Limitations in CH-09. Marking DEM-02 as Safety on P7.1 disables the thesis-only pass and says TRL-04 must pass. Reset the database afterwards.",
    },
    {
      screen: "Trial log and PoC evaluation with a failed trial (RDP-456)",
      loginAs: by.email,
      path: screen(TRIAL_LOG),
      expect:
        "TRL-04 is on Fail with DEM-02 at 13.1, Passed 5 of 6, Failed 1, and ISS-P02 is Open with Re-Tested? No and Impact Minor (Issues closed 2 of 3, Open issues 1). On P7.5, EVL-01, EVL-02 and EVL-04 are at Achieved TRL 3, Average TRL is 3.4, Capabilities at target 2 of 5, and the last two summary lines are Failed. Reset the database afterwards.",
    },
  ],
}
