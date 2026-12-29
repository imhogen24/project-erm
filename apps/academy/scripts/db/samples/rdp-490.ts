import { and, eq } from "drizzle-orm"

import type { Database } from "@/db"
import { aiRequests, type JsonObject } from "@/db/schema"
import { tableOf } from "@/lib/gate"
import type { SigningRole } from "@/lib/phase-signers"
import {
  CAD_CLASH_DFMA,
  CONSTR_REQS,
  DEFINITIVE_SPEC,
  FEA_RESULTS,
  MATH_GROUPS,
  MESH_PARITY,
  ORGANS,
  PRELIM_LAYOUT,
  VV_CHARTER,
} from "@/lib/tool-id"
import { sampleChoiceSettled } from "@/samples/concept-choice"
import { sampleOrgans } from "@/samples/concepts"
import type { AiProvider } from "@/server/ai/provider"
import { readAnswer } from "@/server/ai/read-answer"
import { checkScreen } from "@/server/ai-check/check-screen"
import type { ScreenAiAnswer, WarningAdvice } from "@/server/ai-check/schema"
import { NOTHING_JOINS_THESE_TWO } from "@/workbooks/02B/organs-ai"
import { TOLERANCE_FOR_SOMETHING_ELSE } from "@/workbooks/02C/constr-reqs-loads-ai"
import { NOT_FOR_FOOD } from "@/workbooks/02C/definitive-spec-ai"
import { LOAD_LEFT_OUT } from "@/workbooks/02C/math-groups-ai"
import {
  LOAD_NOT_APPLIED,
  PROPERTY_LOOKS_WRONG,
} from "@/workbooks/02D/vv-charter-ai"

import { handInPhases, type HandedPhase } from "../hand-in-phases"
import {
  atKnust,
  firstPhase,
  limitsSetBy,
  mensahBonsu,
  secondPhase,
  type SeedPerson,
  type SeedProject,
} from "../seed-data"
import { sampleConstrReqs, sampleMathGroups } from "../seed-layout"
import {
  sampleCadDfma,
  sampleCadDfmaSettled,
  sampleDefinitiveSpec,
  sampleDefinitiveSpecSettled,
  samplePrelimLayout,
} from "../seed-layout-rest"
import { sampleMeshParity } from "../seed-mesh-parity"
import { fillScreens } from "../seed-screens"
import { sampleCharter, sampleResults } from "../seed-simulation"
import { sampleProject, type IdOf } from "../seed-supervisors"
import type { Sample } from "./sample"

// A Studio AI workspace with three projects covering the six AI-04 screens of
// 02B, 02C and 02D. Seeding never calls Anthropic: each written answer goes
// through the app's own checks.

const looseDriveId = "IGA-2026-490"

const weakStandId = "IGA-2026-490-2"

const looseGuardId = "IGA-2026-490-3"

const workspace = "Strength Studio Team 2026"

const akua: SeedPerson = {
  name: "Akua Frimpong",
  email: "strength.lead@university.example",
  details: atKnust("student", "+233 24 490 4900"),
}

const yaw: SeedPerson = {
  name: "Yaw Badu",
  email: "strength.second@university.example",
  details: atKnust("student", "+233 24 490 4901"),
}

const by = akua

type Records = Parameters<typeof fillScreens>[1]["records"]

const conceptSigners: SigningRole[] = ["PL", "DE", "AN"]

const FIRST = { submitted: 15, approved: 13 } as const

function baseProject(
  requestId: string,
  name: string,
  problemStatement: string
): SeedProject {
  return {
    requestId,
    name,
    serviceTrack: "AC-PD",
    workspace,
    team: [
      { person: akua, role: "PL" },
      { person: yaw, role: "DE" },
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
    calendarDaysAgo: 17,
    askedDaysAgo: 18,
  }
}

function reviewFor(requestId: string) {
  return {
    requestId,
    limits: limitsSetBy(mensahBonsu),
    releasedBy: akua,
    submitted: {
      signatures: conceptSigners.map((role) => ({
        by: role === "DE" ? yaw : akua,
        role,
      })),
      by: akua,
      daysAgo: FIRST.submitted,
    },
    approved: { by: mensahBonsu, daysAgo: FIRST.approved },
  }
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

async function checkOnce(
  database: Database,
  {
    projectId,
    toolId,
    actor,
    answer,
  }: {
    projectId: string
    toolId: string
    actor: string
    answer: ScreenAiAnswer & { advice: WarningAdvice[] }
  }
) {
  const existing = await database
    .select({ id: aiRequests.id })
    .from(aiRequests)
    .where(
      and(eq(aiRequests.projectId, projectId), eq(aiRequests.toolId, toolId))
    )

  if (existing.length > 0) {
    return
  }

  await checkScreen({
    ctx: { database, actor },
    input: { projectId, toolId },
    provider: writtenProvider(answer),
  })
}

// ---- Project 1: 02B open (ORG-07 loose drive) ----

const looseDriveOrgans: JsonObject = {
  organs: tableOf(sampleOrgans, "organs").map((row, index) =>
    index === 6
      ? { ...row, surfaces: "2.2 kW motor on a slotted base" }
      : row
  ),
}

const looseDriveSecondPhase = secondPhase(akua, sampleChoiceSettled).map(
  (record) =>
    record.toolId === ORGANS
      ? { ...record, values: looseDriveOrgans }
      : record
)

const organsAnswer: ScreenAiAnswer & { advice: WarningAdvice[] } = {
  advice: [],
  suggestions: [
    {
      kind: NOTHING_JOINS_THESE_TWO,
      mode: "note",
      table: "organs",
      row: "ORG-07",
      secondRow: "ORG-05",
      cells: [{ cell: "surfaces", value: null }],
      why: "ORG-07 drives the machine and ORG-05 is the grating drum, but neither names the surface or part that joins them.",
      quote: "2.2 kW motor on a slotted base",
    },
  ],
}

// ---- Project 2: 02C open (weak stand) ----

const weakStandMathGroups: JsonObject = {
  ...sampleMathGroups,
  calculations: tableOf(sampleMathGroups, "calculations").map((row, index) =>
    index === 6 ? { ...row, overturningMoment: 110 } : row
  ),
}

const weakStandDefinitiveSpec: JsonObject = {
  parts: tableOf(sampleDefinitiveSpec, "parts").map((row, index) =>
    index === 8 ? { ...row, material: "S235JR Mild Steel" } : row
  ),
}

const weakStandScreens: Records = [
  { by, toolId: CONSTR_REQS, values: sampleConstrReqs },
  { by, toolId: MATH_GROUPS, values: weakStandMathGroups },
  {
    by,
    toolId: PRELIM_LAYOUT,
    values: samplePrelimLayout,
    drawings: [{ field: "layoutSketch", picture: "prelim-layout" }],
  },
  {
    by,
    toolId: DEFINITIVE_SPEC,
    values: weakStandDefinitiveSpec,
    drawings: [{ field: "definitiveLayout", picture: "definitive-fits" }],
  },
  { by, toolId: CAD_CLASH_DFMA, values: sampleCadDfma },
]

const constrReqsAnswer: ScreenAiAnswer & { advice: WarningAdvice[] } = {
  advice: [],
  suggestions: [
    {
      kind: TOLERANCE_FOR_SOMETHING_ELSE,
      mode: "note",
      table: "requirements",
      row: "RQN-09",
      secondRow: null,
      cells: [{ cell: "tolerance", value: null }],
      why: "The requirement asks for low-flow rinse and washdown drainage, while the tolerance sets surface roughness.",
      quote: "Ra <= 1.6 um",
    },
  ],
}

const mathGroupsAnswer: ScreenAiAnswer & { advice: WarningAdvice[] } = {
  advice: [
    {
      key: "MM-7",
      advice:
        "Spread the feet of the Base Frame Weldment, or lower the hopper.",
    },
  ],
  suggestions: [
    {
      kind: LOAD_LEFT_OUT,
      mode: "note",
      table: "calculations",
      row: "MM-3",
      secondRow: null,
      cells: [{ cell: "torque", value: null }],
      why: "LD-03 has a design load of 79.575.",
      quote: "Shaft torsional shear stress",
    },
  ],
}

const definitiveSpecAnswer: ScreenAiAnswer & { advice: WarningAdvice[] } = {
  advice: [
    {
      key: "budget",
      advice:
        "Look at the 1.5 kW Electric Motor and the Peeling/Grating Drum first, as they cost the most.",
    },
  ],
  suggestions: [
    {
      kind: NOT_FOR_FOOD,
      mode: "note",
      table: "parts",
      row: "PRT-09",
      secondRow: null,
      cells: [{ cell: "material", value: null }],
      why: "The Discharge Chute touches food, and S235JR Mild Steel is not food-grade.",
      quote: "Discharge Chute",
    },
  ],
}

// ---- Project 3: 02D open (loose guard) ----

const handedForP3: HandedPhase[] = [
  {
    workbook: "02B",
    roles: conceptSigners,
    records: [],
    submitted: 10,
    approved: 8,
  },
]

const handedForP4: HandedPhase[] = [
  ...handedForP3,
  {
    workbook: "02C",
    roles: ["DE", "AN", "CA"],
    records: [
      { by, toolId: CONSTR_REQS, values: sampleConstrReqs },
      { by, toolId: MATH_GROUPS, values: sampleMathGroups },
      {
        by,
        toolId: PRELIM_LAYOUT,
        values: samplePrelimLayout,
        drawings: [{ field: "layoutSketch", picture: "prelim-layout" }],
      },
      {
        by,
        toolId: DEFINITIVE_SPEC,
        values: sampleDefinitiveSpecSettled,
        drawings: [{ field: "definitiveLayout", picture: "definitive-fits" }],
      },
      { by, toolId: CAD_CLASH_DFMA, values: sampleCadDfmaSettled },
    ],
    submitted: 5,
    approved: 3,
  },
]

const looseGuardCharter: JsonObject = {
  ...sampleCharter,
  materials: tableOf(sampleCharter, "materials").map((row, index) =>
    index === 0 ? { ...row, elastic: 19.3 } : row
  ),
  cases: tableOf(sampleCharter, "cases").map((row, index) =>
    index === 1
      ? { ...row, applied: "31.83 N·m tuber jam torque + 0–200 Hz modal" }
      : row
  ),
}

const looseGuardResults: JsonObject = {
  ...sampleResults,
  results: tableOf(sampleResults, "results").map((row) =>
    row.id === "SIM-05" ? { ...row, stress: 121 } : row
  ),
}

const looseGuardScreens: Records = [
  { by, toolId: VV_CHARTER, values: looseGuardCharter },
  {
    by,
    toolId: MESH_PARITY,
    values: sampleMeshParity,
    drawings: [{ field: "meshCanvas", picture: "mesh-density" }],
  },
  {
    by,
    toolId: FEA_RESULTS,
    values: looseGuardResults,
    drawings: [{ field: "contourPlots", picture: "fea-contours" }],
  },
]

const charterAnswer: ScreenAiAnswer & { advice: WarningAdvice[] } = {
  advice: [],
  suggestions: [
    {
      kind: PROPERTY_LOOKS_WRONG,
      mode: "note",
      table: "materials",
      row: "VVM-01",
      secondRow: null,
      cells: [{ cell: "elastic", value: null }],
      why: "VVM-02 is stainless steel too and has 193 GPa.",
      quote: "AISI 316L SS",
    },
    {
      kind: LOAD_NOT_APPLIED,
      mode: "note",
      table: "cases",
      row: "SIM-02",
      secondRow: null,
      cells: [{ cell: "applied", value: null }],
      why: "LD-03 has a design load of 79.575.",
      quote: "31.83 N·m tuber jam torque",
    },
  ],
}

const feaResultsAnswer: ScreenAiAnswer & { advice: WarningAdvice[] } = {
  advice: [
    {
      key: "SIM-05",
      advice:
        "Add thickness or a rib near the mounts of the Drum Guard & Discharge Hood.",
    },
    {
      key: "SIM-05-b",
      advice:
        "Stiffen the Drum Guard & Discharge Hood or add a mount to move the mode away from 23.3 Hz.",
    },
    {
      key: "OPT-03",
      advice:
        "Re-run SIM-05 with the thickened hood in the model and update OPT-03 once it passes.",
    },
  ],
  suggestions: [],
}

async function seedStrengthStudio(
  database: Database,
  idOf: IdOf
): Promise<void> {
  const actor = await idOf(akua.email)

  // Project 1: 02B open -> check Organ & Topology.
  const looseDrive = await sampleProject(database, looseDriveId)

  if (looseDrive?.status === "active") {
    await checkOnce(database, {
      projectId: looseDrive.id,
      toolId: ORGANS,
      actor,
      answer: organsAnswer,
    })
  }

  // Project 2: approve 02B, fill 02C, check the three 02C screens.
  const reachedP3 = await handInPhases(database, idOf, {
    requestId: weakStandId,
    serviceTrack: "AC-PD",
    leader: akua,
    team: [yaw],
    supervisor: mensahBonsu,
    phases: handedForP3,
  })

  if (reachedP3) {
    await fillScreens(
      database,
      {
        projectId: reachedP3.projectId,
        requestId: weakStandId,
        records: weakStandScreens,
      },
      idOf
    )
    await reachedP3.tickOnce("02C", ["REL-01", "REL-02", "REL-04"])
  }

  const weakStand = await sampleProject(database, weakStandId)

  if (weakStand?.status === "active") {
    await checkOnce(database, {
      projectId: weakStand.id,
      toolId: CONSTR_REQS,
      actor,
      answer: constrReqsAnswer,
    })
    await checkOnce(database, {
      projectId: weakStand.id,
      toolId: MATH_GROUPS,
      actor,
      answer: mathGroupsAnswer,
    })
    await checkOnce(database, {
      projectId: weakStand.id,
      toolId: DEFINITIVE_SPEC,
      actor,
      answer: definitiveSpecAnswer,
    })
  }

  // Project 3: approve 02B and 02C, fill 02D, check P4.1 and P4.3.
  const reachedP4 = await handInPhases(database, idOf, {
    requestId: looseGuardId,
    serviceTrack: "AC-PD",
    leader: akua,
    team: [yaw],
    supervisor: mensahBonsu,
    phases: handedForP4,
  })

  if (reachedP4) {
    await fillScreens(
      database,
      {
        projectId: reachedP4.projectId,
        requestId: looseGuardId,
        records: looseGuardScreens,
      },
      idOf
    )
    await reachedP4.tickOnce("02D", ["REL-01", "REL-02", "REL-03", "REL-05"])
  }

  const looseGuard = await sampleProject(database, looseGuardId)

  if (looseGuard?.status === "active") {
    await checkOnce(database, {
      projectId: looseGuard.id,
      toolId: VV_CHARTER,
      actor,
      answer: charterAnswer,
    })
    await checkOnce(database, {
      projectId: looseGuard.id,
      toolId: FEA_RESULTS,
      actor,
      answer: feaResultsAnswer,
    })
  }
}

const pathOf = (requestId: string, toolId: string) =>
  `/projects/<the id of ${requestId}, from its tile>/tools/${toolId}`

export const strengthStudioSample: Sample = {
  people: [akua, yaw],
  workspaces: [
    {
      name: workspace,
      plan: "studio_ai",
      owner: akua,
      members: [yaw],
    },
  ],
  project: baseProject(
    looseDriveId,
    "Cassava Peeler with a Loose Drive",
    "Small-scale cassava peelers lose power and vibrate when the motor drive is not cleanly tied to the grating drum. Design a peeler whose drive interfaces and organ layout are clearly specified."
  ),
  alsoProject: [
    baseProject(
      weakStandId,
      "Cassava Peeler with a Weak Stand",
      "Benchtop cassava peelers risk tipping under eccentric batch loads and overspending on imported parts. Design a stable, food-safe peeler within the GHS 4,200 budget cap."
    ),
    baseProject(
      looseGuardId,
      "Cassava Peeler with a Loose Guard",
      "The thin guard of a cassava peeler resonates with the motor drive and fails under shock loads. Validate the guard, shaft and frame by FEA and modal analysis."
    ),
  ],
  screens: [
    { requestId: looseDriveId, records: firstPhase(akua, yaw) },
    { requestId: weakStandId, records: firstPhase(akua, yaw) },
    { requestId: looseGuardId, records: firstPhase(akua, yaw) },
  ],
  reviews: [
    reviewFor(looseDriveId),
    reviewFor(weakStandId),
    reviewFor(looseGuardId),
  ],
  nextScreens: [
    { requestId: looseDriveId, records: looseDriveSecondPhase },
    {
      requestId: weakStandId,
      records: secondPhase(akua, sampleChoiceSettled),
    },
    {
      requestId: looseGuardId,
      records: secondPhase(akua, sampleChoiceSettled),
    },
  ],
  more: seedStrengthStudio,
  previews: [
    {
      screen: "AI notes on Organ & Topology (RDP-490)",
      loginAs: akua.email,
      path: pathOf(looseDriveId, ORGANS),
      expect:
        'Top bar has Check with AI. Above the sheet is "AI suggestions, 1": Nothing joins these two ("ORG-07, Action Surfaces & Interfaces, ORG-05", quote "2.2 kW motor on a slotted base"), with Dismiss and no Accept. Changing the surfaces of ORG-07 makes the note go.',
    },
    {
      screen: "AI notes on Constr Reqs & Loads (RDP-490)",
      loginAs: akua.email,
      path: pathOf(weakStandId, CONSTR_REQS),
      expect:
        'Top bar has Check with AI. Above the sheet is "AI suggestions, 1": Tolerance for something else on RQN-09 (quote "Ra <= 1.6 um"), with Dismiss and no Accept.',
    },
    {
      screen: "Engineering warnings and notes on Math & Constr Groups (RDP-490)",
      loginAs: akua.email,
      path: pathOf(weakStandId, MATH_GROUPS),
      expect:
        'Top bar has Check with AI. Above the sheet is "AI suggestions, 2": Weak safety factor ("MM-7 has a safety factor of 1.727, below 2.0.", advice "Spread the feet of the Base Frame Weldment, or lower the hopper.") and Load left out on MM-3 ("LD-03 has a design load of 79.575."). Typing 95 as MM-7 overturning moment removes the warning; typing 79.575 as MM-3 torque removes the note.',
    },
    {
      screen: "Engineering warnings and notes on Definitive Spec (RDP-490)",
      loginAs: akua.email,
      path: pathOf(weakStandId, DEFINITIVE_SPEC),
      expect:
        'Top bar has Check with AI. Above the sheet is "AI suggestions, 2": Over budget ("The parts cost GHS 4,280, GHS 80 over the budget cap.") on Parts, and Not for food on PRT-09 (quote "Discharge Chute"). Changing PRT-09 material to AISI 304 SS removes its note; typing 870 for the motor removes Over budget.',
    },
    {
      screen: "AI notes on V&V Charter & BCs (RDP-490)",
      loginAs: akua.email,
      path: pathOf(looseGuardId, VV_CHARTER),
      expect:
        'Top bar has Check with AI. Above the sheet is "AI suggestions, 2": Property looks wrong on VVM-01 ("VVM-02 is stainless steel too and has 193 GPa.", quote "AISI 316L SS") and Load not applied on SIM-02 ("LD-03 has a design load of 79.575.", quote "31.83 N·m tuber jam torque").',
    },
    {
      screen: "Engineering warnings on FEA Results & Opt (RDP-490)",
      loginAs: akua.email,
      path: pathOf(looseGuardId, FEA_RESULTS),
      expect:
        'Top bar has Check with AI. Above the sheet is "AI suggestions, 3": Weak safety factor ("SIM-05 has a safety factor of 1.776, below 2.0."), Near a driving frequency ("SIM-05 has a first mode of 46.5 Hz, near 2 × 23.3 Hz."), and Open hotspot ("OPT-03 is not closed."). Typing 60 Hz for SIM-05 removes Near a driving frequency and leaves the safety factor. Check supervisor view (no buttons), light, dark, keyboard alone and 375px.',
    },
  ],
}
