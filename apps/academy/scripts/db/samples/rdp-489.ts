import { eq } from "drizzle-orm"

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
  PRELIM_LAYOUT,
  VV_CHARTER,
} from "@/lib/tool-id"
import { sampleChoiceSettled } from "@/samples/concept-choice"
import type { AiProvider } from "@/server/ai/provider"
import { readAnswer } from "@/server/ai/read-answer"
import { checkScreen } from "@/server/ai-check/check-screen"
import type { ScreenAiAnswer, WarningAdvice } from "@/server/ai-check/schema"

import { handInPhases, type HandedPhase } from "../hand-in-phases"
import {
  atKnust,
  firstPhase,
  limitsSetBy,
  mensahBonsu,
  secondPhase,
  type SeedPerson,
} from "../seed-data"
import { sampleConstrReqs, sampleMathGroups } from "../seed-layout"
import {
  sampleCadDfmaSettled,
  sampleDefinitiveSpecSettled,
  samplePrelimLayout,
} from "../seed-layout-rest"
import { sampleMeshParity } from "../seed-mesh-parity"
import { fillScreens } from "../seed-screens"
import { sampleCharter, sampleResults } from "../seed-simulation"
import { sampleProject, type IdOf } from "../seed-supervisors"
import type { Sample } from "./sample"

// A Studio AI team in its fourth phase whose Mesh & Parity screen has two failing
// rows and two waiting AI-04 warnings with advice. Seeding never calls Anthropic: the
// written answer goes through the app's own checks.

const requestId = "IGA-2026-489"

const workspace = "Mesh Studio Team 2026"

const efua: SeedPerson = {
  name: "Efua Sarpong",
  email: "mesh.lead@university.example",
  details: atKnust("student", "+233 24 489 4890"),
}

const kwame: SeedPerson = {
  name: "Kwame Ntim",
  email: "mesh.second@university.example",
  details: atKnust("student", "+233 24 489 4891"),
}

const by = efua

type Records = Parameters<typeof fillScreens>[1]["records"]

const conceptSigners: SigningRole[] = ["PL", "DE", "AN"]

const FIRST = { submitted: 15, approved: 13 } as const

const handed: HandedPhase[] = [
  {
    workbook: "02B",
    roles: conceptSigners,
    records: [],
    submitted: 10,
    approved: 8,
  },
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

const coarseMeshParity: JsonObject = {
  meshStudy: tableOf(sampleMeshParity, "meshStudy").map((row, index) =>
    index === 4 ? { ...row, fineStress: 128 } : row
  ),
  parity: tableOf(sampleMeshParity, "parity").map((row, index) =>
    index === 1 ? { ...row, feaResult: 0.24 } : row
  ),
}

const simulation: Records = [
  { by, toolId: VV_CHARTER, values: sampleCharter },
  {
    by,
    toolId: MESH_PARITY,
    values: coarseMeshParity,
    drawings: [{ field: "meshCanvas", picture: "mesh-density" }],
  },
  {
    by,
    toolId: FEA_RESULTS,
    values: sampleResults,
    drawings: [{ field: "contourPlots", picture: "fea-contours" }],
  },
]

const checkedReleases = ["REL-01", "REL-02", "REL-03", "REL-05"] as const

const answer: ScreenAiAnswer & { advice: WarningAdvice[] } = {
  advice: [
    {
      key: "MSH-05",
      advice:
        "Refine the mesh around the mounts of the guard, and run both meshes again.",
    },
    {
      key: "PAR-02",
      advice:
        "MM-6 is a beam held at both ends. Check that SIM-04 holds the frame in the same way.",
    },
  ],
  suggestions: [],
}

const written: AiProvider = {
  model: "sample",
  ask: async ({ schema }) => ({
    answer: readAnswer(schema, JSON.stringify(answer)),
    tokens: { tokensIn: 0, tokensOut: 0 },
  }),
}

async function reachCoarseMesh(database: Database, idOf: IdOf): Promise<void> {
  const reached = await handInPhases(database, idOf, {
    requestId,
    serviceTrack: "AC-PD",
    leader: efua,
    team: [kwame],
    supervisor: mensahBonsu,
    phases: handed,
  })

  if (reached) {
    const { projectId, tickOnce } = reached

    await fillScreens(
      database,
      { projectId, requestId, records: simulation },
      idOf
    )
    await tickOnce("02D", checkedReleases)
  }

  const project = await sampleProject(database, requestId)

  if (project?.status !== "active") {
    return
  }

  const asked = await database
    .select({ id: aiRequests.id })
    .from(aiRequests)
    .where(eq(aiRequests.projectId, project.id))

  if (asked.length > 0) {
    return
  }

  await checkScreen({
    ctx: { database, actor: await idOf(efua.email) },
    input: { projectId: project.id, toolId: MESH_PARITY },
    provider: written,
  })
}

const screenPath = `/projects/<the id of ${requestId}, from its tile>/tools/${MESH_PARITY}`

export const coarseMeshSample: Sample = {
  people: [efua, kwame],
  workspaces: [
    {
      name: workspace,
      plan: "studio_ai",
      owner: efua,
      members: [kwame],
    },
  ],
  project: {
    requestId,
    name: "Cassava Peeler with a Coarse Mesh",
    serviceTrack: "AC-PD",
    workspace,
    team: [
      { person: efua, role: "PL" },
      { person: kwame, role: "DE" },
    ],
    leaderAlso: ["AN", "CA", "TE"],
    details: {
      problemStatement:
        "The thin guard of a small cassava peeler shakes when the drum turns, and its screws work loose. Design a peeler with a welded guard that is stiff enough not to vibrate with the drum or the motor.",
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
  },
  screens: [{ requestId, records: firstPhase(efua, kwame) }],
  reviews: [
    {
      requestId,
      limits: limitsSetBy(mensahBonsu),
      releasedBy: efua,
      submitted: {
        signatures: conceptSigners.map((role) => ({
          by: role === "DE" ? kwame : efua,
          role,
        })),
        by: efua,
        daysAgo: FIRST.submitted,
      },
      approved: { by: mensahBonsu, daysAgo: FIRST.approved },
    },
  ],
  nextScreens: [{ requestId, records: secondPhase(efua, sampleChoiceSettled) }],
  more: reachCoarseMesh,
  previews: [
    {
      screen: "Engineering warnings on Mesh & Parity (RDP-489)",
      loginAs: efua.email,
      path: screenPath,
      expect:
        'Top bar has Check with AI beside Import data. Above the sheet is "AI suggestions, 2": Mesh too coarse ("MSH-05, Fine Stress (MPa)", "MSH-05 changes by 7.656%. The limit is below 5%.", "Refine the mesh around the mounts of the guard, and run both meshes again.") and Does not agree with the hand calculation ("PAR-02, FEA Result", "PAR-02 is 13.302% from MM-6. The limit is 5%.", "MM-6 is a beam held at both ends. Check that SIM-04 holds the frame in the same way."), each with Dismiss and no Accept. Pressing each Where button focuses its cell, also at 375px. Typing 121 in MSH-05 Fine Stress removes its warning; typing 127 shows 6.929% and the app\'s own advice. Dismissing and running Check with AI with the same numbers says "Nothing to point out."; changing the failing number brings it back with practice advice. Check light, dark, the keyboard alone and 375px. Reset the database afterwards.',
    },
    {
      screen:
        "Engineering warnings on Mesh & Parity, as the supervisor (RDP-489)",
      loginAs: mensahBonsu.email,
      path: screenPath,
      expect:
        'Shows "AI suggestions, 2" with the same two warnings without Dismiss or Where buttons, and no Check with AI button.',
    },
  ],
}
