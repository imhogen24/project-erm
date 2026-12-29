import { and, eq } from "drizzle-orm"

import type { Database } from "@/db"
import { aiRequests, type JsonObject } from "@/db/schema"
import { tableOf } from "@/lib/gate"
import {
  BUILD_SAFETY,
  EDDMS_QA,
  MASTER_BOM,
  PROTO_KIT,
  TEST_VS_SPEC,
} from "@/lib/tool-id"
import { sampleChoiceSettled } from "@/samples/concept-choice"
import { sampleDrawingQa } from "@/samples/drawings"
import { sampleAssyTree, sampleMasterBom } from "@/samples/parts"
import {
  sampleBuildSafety,
  sampleBuildSafetyPassed,
  sampleProtoKit,
  sampleProtoKitPassed,
  sampleTestsOfSheet,
  sampleTestsPlanned,
} from "@/samples/prototype"
import type { AiProvider } from "@/server/ai/provider"
import { readAnswer } from "@/server/ai/read-answer"
import { checkScreen } from "@/server/ai-check/check-screen"
import type { ScreenAiAnswer, WarningAdvice } from "@/server/ai-check/schema"
import {
  CHANGE_NOT_IN_PART,
  DOES_NOT_MATCH_PARTS_LIST,
  PASSED_ASKS_CHANGE,
  PRICE_HAS_MOVED,
} from "@/workbooks/02E/ai-check"
import {
  DOES_NOT_FIX_CAUSE,
  DOES_NOT_MEET_TARGET,
  NOT_PART_IN_PARTS_LIST,
} from "@/workbooks/02F/ai-check"

import { handInPhases, type HandedPhase } from "../hand-in-phases"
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
  type SeedProject,
  type SeedReview,
} from "../seed-data"
import { fillScreens } from "../seed-screens"
import { sampleProject, type IdOf } from "../seed-supervisors"
import type { Sample } from "./sample"

// A Studio AI team with three cassava peeler projects showing the AI-04 warnings
// and notes across the five screens of 02E and 02F:
// 1. IGA-2026-491   "Cassava Peeler with Old Drawings" (02E open: Master BOM 2, EDDMS 7-Gate & QA 3)
// 2. IGA-2026-491-2 "Cassava Peeler with Dear Kits" (02F open before tests: Proto Plan & Kit 3, Build & Safety 2)
// 3. IGA-2026-491-3 "Cassava Peeler with a Leaking Chute" (02F open after tests: Test vs Spec & ECO 3)
// Seeding never calls Anthropic: each written answer goes through the app's own checks.

export const OLD_DRAWINGS = "IGA-2026-491"

export const DEAR_KITS = "IGA-2026-491-2"

export const LEAKING_CHUTE = "IGA-2026-491-3"

const workspace = "Workshop Studio Team 2026"

const kwabena: SeedPerson = {
  name: "Kwabena Asiedu",
  email: "workshop.lead@university.example",
  details: atKnust("student", "+233 24 491 4910"),
}

const adjoa: SeedPerson = {
  name: "Adjoa Pomaa",
  email: "workshop.second@university.example",
  details: atKnust("student", "+233 24 491 4911"),
}

const team = [adjoa]

const projectOf = (
  requestId: string,
  name: string,
  problemStatement: string,
  days: { calendar: number; asked: number }
): SeedProject => ({
  requestId,
  name,
  serviceTrack: "AC-PD",
  workspace,
  team: [
    { person: kwabena, role: "PL" },
    { person: adjoa, role: "DE" },
  ],
  leaderAlso: ["AN", "CA", "TE"],
  details: {
    problemStatement,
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
  calendarDaysAgo: days.calendar,
  askedDaysAgo: days.asked,
})

const firstReviewOf = (
  requestId: string,
  { withProtoCap, submitted, approved }: { withProtoCap: boolean; submitted: number; approved: number }
): SeedReview => ({
  requestId,
  limits: withProtoCap
    ? [...limitsSetBy(mensahBonsu), prototypeCap]
    : limitsSetBy(mensahBonsu),
  releasedBy: kwabena,
  submitted: {
    signatures: conceptSigners.map((role) => ({
      by: role === "DE" ? adjoa : kwabena,
      role,
    })),
    by: kwabena,
    daysAgo: submitted,
  },
  approved: { by: mensahBonsu, daysAgo: approved },
})

const handedToP5: HandedPhase[] = [
  {
    workbook: "02B",
    roles: conceptSigners,
    records: [],
    submitted: 15,
    approved: 13,
  },
  {
    workbook: "02C",
    roles: layoutSigners,
    records: layoutRecords(kwabena),
    submitted: 10,
    approved: 8,
  },
  {
    workbook: "02D",
    roles: conceptSigners,
    records: simulationRecords(kwabena),
    submitted: 5,
    approved: 3,
  },
]

const handedToP6: HandedPhase[] = [
  {
    workbook: "02B",
    roles: conceptSigners,
    records: [],
    submitted: 20,
    approved: 18,
  },
  {
    workbook: "02C",
    roles: layoutSigners,
    records: layoutRecords(kwabena),
    submitted: 15,
    approved: 13,
  },
  {
    workbook: "02D",
    roles: conceptSigners,
    records: simulationRecords(kwabena),
    submitted: 10,
    approved: 8,
  },
  {
    workbook: "02E",
    roles: partsSigners,
    records: partsRecords(kwabena),
    submitted: 5,
    approved: 3,
  },
]

// Project 1 edits: BOM-12 still has old 1.5 mm thickness; DWG-04 has Ø30 shaft;
// QA-02 is Pass with a finding asking to change the keyway fillet.
const oldDrawingsBom: JsonObject = {
  ...sampleMasterBom,
  parts: tableOf(sampleMasterBom, "parts").map((row, index) =>
    index === 11
      ? { ...row, name: "1.5 mm SS304 Belt & Drum Guard (OPT-03)" }
      : row
  ),
}

const oldDrawingsQa: JsonObject = {
  drawings: tableOf(sampleDrawingQa, "drawings").map((row, index) =>
    index === 3
      ? { ...row, title: "IGA-CP-PLR-001/002 Peeling Drum & Ø30 g6 Shaft" }
      : row
  ),
  redlines: tableOf(sampleDrawingQa, "redlines").map((row, index) =>
    index === 1
      ? { ...row, finding: "Keyway fillet must still be changed to R1.5" }
      : row
  ),
}

// Project 2 edits: FIT-03 measured 0.17 mm radial runout while marked Pass.
const dearKitsSafety: JsonObject = {
  ...sampleBuildSafety,
  checks: tableOf(sampleBuildSafety, "checks").map((row, index) =>
    index === 2 ? { ...row, measured: "0.17 mm radial runout" } : row
  ),
}

// Project 3 edits: ECO-P6-01 change is "Paint the frame again".
const leakingChuteTests: JsonObject = {
  ...sampleTestsOfSheet,
  changeOrders: tableOf(sampleTestsOfSheet, "changeOrders").map((row, index) =>
    index === 0 ? { ...row, change: "Paint the frame again" } : row
  ),
}

const writtenProvider = (
  answer: ScreenAiAnswer & { advice: WarningAdvice[] }
): AiProvider => ({
  model: "sample",
  ask: async ({ schema }) => ({
    answer: readAnswer(schema, JSON.stringify(answer)),
    tokens: { tokensIn: 0, tokensOut: 0 },
  }),
})

async function seedCheckOnce(
  database: Database,
  idOf: IdOf,
  {
    requestId,
    toolId,
    answer,
  }: {
    requestId: string
    toolId: string
    answer: ScreenAiAnswer & { advice: WarningAdvice[] }
  }
) {
  const project = await sampleProject(database, requestId)

  if (project?.status !== "active") {
    return
  }

  const asked = await database
    .select({ id: aiRequests.id })
    .from(aiRequests)
    .where(
      and(eq(aiRequests.projectId, project.id), eq(aiRequests.toolId, toolId))
    )

  if (asked.length > 0) {
    return
  }

  await checkScreen({
    ctx: { database, actor: await idOf(kwabena.email) },
    input: { projectId: project.id, toolId },
    provider: writtenProvider(answer),
  })
}

async function reachAllWorkshopProjects(
  database: Database,
  idOf: IdOf
): Promise<void> {
  // 1. Cassava Peeler with Old Drawings (P5 open).
  const p1 = await handInPhases(database, idOf, {
    requestId: OLD_DRAWINGS,
    serviceTrack: "AC-PD",
    leader: kwabena,
    team,
    supervisor: mensahBonsu,
    phases: handedToP5,
  })

  if (p1) {
    await fillScreens(
      database,
      {
        projectId: p1.projectId,
        requestId: OLD_DRAWINGS,
        records: [
          { by: kwabena, toolId: MASTER_BOM, values: oldDrawingsBom },
          {
            by: kwabena,
            toolId: "02E-P6.2",
            values: sampleAssyTree,
            drawings: [{ field: "explodedView", picture: "exploded-assembly" }],
          },
          {
            by: kwabena,
            toolId: EDDMS_QA,
            values: oldDrawingsQa,
            drawings: [
              { field: "generalAssembly", picture: "general-assembly" },
            ],
          },
        ],
      },
      idOf
    )
    await p1.tickOnce("02E", ["REL-02", "REL-04", "REL-05"])
  }

  await seedCheckOnce(database, idOf, {
    requestId: OLD_DRAWINGS,
    toolId: MASTER_BOM,
    answer: {
      advice: [],
      suggestions: [
        {
          kind: PRICE_HAS_MOVED,
          mode: "note",
          table: "parts",
          row: "BOM-11",
          secondRow: null,
          cells: [{ cell: "unitCost", value: null }],
          why: "PRT-06 was GHS 260.",
          quote: "V-Belt & Pulley Transmission Set",
        },
        {
          kind: CHANGE_NOT_IN_PART,
          mode: "note",
          table: "parts",
          row: "BOM-12",
          secondRow: null,
          cells: [{ cell: "name", value: null }],
          why: "OPT-03 makes this guard 2.0 mm thick.",
          quote: "1.5 mm SS304",
        },
      ],
    },
  })

  await seedCheckOnce(database, idOf, {
    requestId: OLD_DRAWINGS,
    toolId: EDDMS_QA,
    answer: {
      advice: [
        {
          key: "QA-05",
          advice:
            "Update DWG-07 to 2.0 mm SS304, re-issue and check QA-05 again.",
        },
      ],
      suggestions: [
        {
          kind: DOES_NOT_MATCH_PARTS_LIST,
          mode: "note",
          table: "drawings",
          row: "DWG-04",
          secondRow: null,
          cells: [{ cell: "title", value: null }],
          why: "BOM-04 is a Ø25 shaft.",
          quote: "Ø30 g6 Shaft",
        },
        {
          kind: PASSED_ASKS_CHANGE,
          mode: "note",
          table: "redlines",
          row: "QA-02",
          secondRow: null,
          cells: [{ cell: "finding", value: null }],
          why: "QA-02 is on Pass, but the note says the keyway fillet must still be changed.",
          quote: "must still be changed",
        },
      ],
    },
  })

  // 2. Cassava Peeler with Dear Kits (P6 open, before tests).
  const p2 = await handInPhases(database, idOf, {
    requestId: DEAR_KITS,
    serviceTrack: "AC-PD",
    leader: kwabena,
    team,
    supervisor: mensahBonsu,
    phases: handedToP6,
  })

  if (p2) {
    await fillScreens(
      database,
      {
        projectId: p2.projectId,
        requestId: DEAR_KITS,
        records: prototypeRecords(kwabena, {
          kit: sampleProtoKit,
          safety: dearKitsSafety,
          tests: sampleTestsPlanned,
          hasPhotos: false,
        }),
      },
      idOf
    )
  }

  await seedCheckOnce(database, idOf, {
    requestId: DEAR_KITS,
    toolId: PROTO_KIT,
    answer: {
      advice: [
        {
          key: "SRC-02",
          advice:
            "Check the vendor quote for BOM-03 and BOM-04, or update their unit costs in the parts list.",
        },
        {
          key: "SRC-05",
          advice:
            "Check that BOM-08, BOM-12, BOM-13 and BOM-16 are all included in the GHS 470 quote.",
        },
      ],
      suggestions: [
        {
          kind: NOT_PART_IN_PARTS_LIST,
          mode: "note",
          table: "kits",
          row: "SRC-04",
          secondRow: null,
          cells: [{ cell: "name", value: null }],
          why: "BOM-09 is a 1.0 kW motor.",
          quote: "1.5 kW 1-Ph Motor",
        },
      ],
    },
  })

  await seedCheckOnce(database, idOf, {
    requestId: DEAR_KITS,
    toolId: BUILD_SAFETY,
    answer: {
      advice: [
        {
          key: "DEV-02",
          advice:
            "Sync the BOM-12 mount slot change into Rev B CAD, then close DEV-02.",
        },
      ],
      suggestions: [
        {
          kind: DOES_NOT_MEET_TARGET,
          mode: "note",
          table: "checks",
          row: "FIT-03",
          secondRow: null,
          cells: [{ cell: "measured", value: null }],
          why: "0.17 mm exceeds the <= 0.10 mm radial runout target.",
          quote: "0.17 mm radial runout",
        },
      ],
    },
  })

  // 3. Cassava Peeler with a Leaking Chute (P6 open, safety & build passed, tests run).
  const p3 = await handInPhases(database, idOf, {
    requestId: LEAKING_CHUTE,
    serviceTrack: "AC-PD",
    leader: kwabena,
    team,
    supervisor: mensahBonsu,
    phases: handedToP6,
  })

  if (p3) {
    await fillScreens(
      database,
      {
        projectId: p3.projectId,
        requestId: LEAKING_CHUTE,
        records: prototypeRecords(kwabena, {
          kit: sampleProtoKitPassed,
          safety: sampleBuildSafetyPassed,
          tests: leakingChuteTests,
          hasPhotos: true,
        }),
      },
      idOf
    )
  }

  await seedCheckOnce(database, idOf, {
    requestId: LEAKING_CHUTE,
    toolId: TEST_VS_SPEC,
    answer: {
      advice: [
        {
          key: "TST-06",
          advice:
            "Look where the water comes out of the lower chute before you add a seal.",
        },
        {
          key: "ECO-P6-01",
          advice:
            "Fix the leak for TST-06, run TST-06 again, then close ECO-P6-01.",
        },
      ],
      suggestions: [
        {
          kind: DOES_NOT_FIX_CAUSE,
          mode: "note",
          table: "changeOrders",
          row: "ECO-P6-01",
          secondRow: null,
          cells: [{ cell: "change", value: null }],
          why: "TST-06 failed for water leaking from the lower chute, which repainting the frame does not fix.",
          quote: "Paint the frame again",
        },
      ],
    },
  })
}

const screenPath = (requestId: string, toolId: string) =>
  `/projects/<the id of ${requestId}, from its tile>/tools/${toolId}`

export const workshopAiSample: Sample = {
  people: [kwabena, adjoa],
  workspaces: [
    {
      name: workspace,
      plan: "studio_ai",
      owner: kwabena,
      members: [adjoa],
    },
  ],
  project: projectOf(
    OLD_DRAWINGS,
    "Cassava Peeler with Old Drawings",
    "Small processors peel cassava by hand and grate it on an open drum. Finalise the parts list and drawings so every simulation change and shaft size agrees with the BOM.",
    { calendar: 22, asked: 23 }
  ),
  alsoProject: [
    projectOf(
      DEAR_KITS,
      "Cassava Peeler with Dear Kits",
      "Small processors peel cassava by hand and grate it on an open drum. Source prototype kits and verify build deviations and pre-power safety checks before testing.",
      { calendar: 27, asked: 28 }
    ),
    projectOf(
      LEAKING_CHUTE,
      "Cassava Peeler with a Leaking Chute",
      "Small processors peel cassava by hand and grate it on an open drum. Test the guarded prototype against its specifications and close every change order.",
      { calendar: 27, asked: 28 }
    ),
  ],
  screens: [
    { requestId: OLD_DRAWINGS, records: firstPhase(kwabena, adjoa) },
    {
      requestId: DEAR_KITS,
      records: withTestedSpecs(firstPhase(kwabena, adjoa)),
    },
    {
      requestId: LEAKING_CHUTE,
      records: withTestedSpecs(firstPhase(kwabena, adjoa)),
    },
  ],
  reviews: [
    firstReviewOf(OLD_DRAWINGS, {
      withProtoCap: false,
      submitted: 20,
      approved: 18,
    }),
    firstReviewOf(DEAR_KITS, {
      withProtoCap: true,
      submitted: 25,
      approved: 23,
    }),
    firstReviewOf(LEAKING_CHUTE, {
      withProtoCap: true,
      submitted: 25,
      approved: 23,
    }),
  ],
  nextScreens: [
    {
      requestId: OLD_DRAWINGS,
      records: secondPhase(kwabena, sampleChoiceSettled),
    },
    {
      requestId: DEAR_KITS,
      records: secondPhase(kwabena, sampleChoiceSettled),
    },
    {
      requestId: LEAKING_CHUTE,
      records: secondPhase(kwabena, sampleChoiceSettled),
    },
  ],
  more: reachAllWorkshopProjects,
  previews: [
    {
      screen: "AI suggestions on Master BOM (RDP-491)",
      loginAs: kwabena.email,
      path: screenPath(OLD_DRAWINGS, MASTER_BOM),
      expect:
        'Top bar has Check with AI beside Import data (and Assy Tree has no Check with AI button). Above the sheet is "AI suggestions, 2": Price has moved on BOM-11 ("PRT-06 was GHS 260.") and Change not in the part on BOM-12 ("OPT-03 makes this guard 2.0 mm thick."), each with Dismiss and no Accept. As supervisor.cl3@university.example it shows the box without buttons. Check light, dark, the keyboard alone and 375px.',
    },
    {
      screen: "AI suggestions on EDDMS 7-Gate & QA (RDP-491)",
      loginAs: kwabena.email,
      path: screenPath(OLD_DRAWINGS, EDDMS_QA),
      expect:
        'Shows "AI suggestions, 3": Open redline on QA-05 ("QA-05 is not closed."), Does not match the parts list on DWG-04 ("BOM-04 is a Ø25 shaft.") and Passed, but asks for a change on QA-02 ("must still be changed"). As supervisor.cl3@university.example it shows the box without buttons.',
    },
    {
      screen: "AI suggestions on Proto Plan & Kit (RDP-491)",
      loginAs: kwabena.email,
      path: screenPath(DEAR_KITS, PROTO_KIT),
      expect:
        'Shows "AI suggestions, 3": Costs more than its parts on SRC-02 ("SRC-02 costs GHS 740. The parts list gives GHS 505 for its parts."), Costs less than its parts on SRC-05 ("SRC-05 costs GHS 470. The parts list gives GHS 630 for its parts.") and Not the part in the parts list on SRC-04 ("BOM-09 is a 1.0 kW motor."). Typing 630 as the cost of SRC-02 removes its warning immediately. Reset the database afterwards.',
    },
    {
      screen: "AI suggestions on Build & Safety (RDP-491)",
      loginAs: kwabena.email,
      path: screenPath(DEAR_KITS, BUILD_SAFETY),
      expect:
        'Shows "AI suggestions, 2": Open deviation on DEV-02 ("DEV-02 is open, and it is Major.") and Does not meet its target on FIT-03 ("0.17 mm radial runout"). Setting DEV-02 CAD Rev B Sync? to Yes and Status to Closed removes its warning; typing "0.07 mm radial runout" for FIT-03 removes its note. Reset the database afterwards.',
    },
    {
      screen: "AI suggestions on Test vs Spec & ECO (RDP-491)",
      loginAs: kwabena.email,
      path: screenPath(LEAKING_CHUTE, TEST_VS_SPEC),
      expect:
        'Shows "AI suggestions, 3": Failed test on TST-06 ("Look where the water comes out of the lower chute before you add a seal."), Open change order on ECO-P6-01 ("ECO-P6-01 is open.") and Does not fix the cause on ECO-P6-01 ("Paint the frame again"). As supervisor.cl3@university.example it shows the box without buttons.',
    },
  ],
}
