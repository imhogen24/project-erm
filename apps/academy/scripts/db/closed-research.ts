import type { Database } from "@/db"
import {
  POC_EVAL,
  PRE_TRIAL,
  PROOF_AND_BOUNDARY,
  RIG_AND_BOM,
  TRIAL_LOG,
} from "@/lib/tool-id"

import { handInPhases } from "./hand-in-phases"
import { beforePlan, reachExperiments, screensAs } from "./reach-experiments"
import { benchmarkSample } from "./samples/rdp-433"
import type { Sample } from "./samples/sample"
import { mensahBonsu, type SeedPerson, type SeedScreens } from "./seed-data"
import {
  sampleEval,
  sampleInspection,
  sampleProof,
  sampleRig,
  sampleTrials,
} from "./seed-proof"
import type { IdOf } from "./seed-supervisors"

// The five screens of 04G of a rig that passed, as this person fills them in.
export const proofScreens = (by: SeedPerson): SeedScreens["records"] => [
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
]

// The tests ended the day after the plan was approved.
const afterPlan = (days: number) => Math.max(0, beforePlan(-days))

type Team = {
  requestId: string
  // Its title, only for a project that is no sample, such as one of a browser test.
  name?: string
  // The leader, who fills everything in.
  by: SeedPerson
  // Who signs beside the leader.
  team?: readonly SeedPerson[]
  // The supervisor's reason for a thesis-only pass after tests that disprove the idea.
  // Left out, the tests support it, and the rig is built and passes.
  disproved?: { reason: string }
}

// Every phase of a research project before its last, with complete answers and approved
// through the app's own steps: P1 to P6 with those of IGA-2026-442, and P7 with those of
// IGA-2026-455. `reach` leaves P8 open and gives the project's ID, or nothing when
// somebody changed the sample by hand. For every sample whose thesis can be written.
export function closedResearch({
  requestId,
  name,
  by,
  team,
  disproved,
}: Team): Pick<Sample, "screens" | "reviews" | "nextScreens"> & {
  reach: (database: Database, idOf: IdOf) => Promise<string | undefined>
} {
  return {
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
          signatures: (["PL", "DE", "AN"] as const).map((role) => ({
            by,
            role,
          })),
          by,
          daysAgo: beforePlan(23),
        },
        approved: { by: mensahBonsu, daysAgo: beforePlan(21) },
      },
    ],
    nextScreens: screensAs({ requestId, by }, benchmarkSample.nextScreens),
    reach: async (database, idOf) => {
      await reachExperiments(database, idOf, {
        requestId,
        name,
        by,
        team,
        isDisproved: disproved !== undefined,
      })

      const reached = await handInPhases(database, idOf, {
        requestId,
        name,
        serviceTrack: "AC-RD",
        leader: by,
        team,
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
            thesisOnly: disproved,
            submitted: afterPlan(2),
            approved: afterPlan(3),
          },
          ...(disproved
            ? []
            : [
                {
                  workbook: "04G" as const,
                  roles: ["DE", "TE", "PL"] as const,
                  records: proofScreens(by),
                  submitted: afterPlan(5),
                  approved: afterPlan(6),
                },
              ]),
        ],
      })

      return reached?.projectId
    },
  }
}
