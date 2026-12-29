import { createFakeTransport } from "@imhogen/engine/email"
import { and, eq } from "drizzle-orm"

import type { Database } from "@/db"
import { aiRequests, type JsonObject } from "@/db/schema"
import { tableOf } from "@/lib/gate"
import type { SigningRole } from "@/lib/phase-signers"
import {
  EQUIPMENT_DATASHEETS,
  EQUIPMENT_SCHEDULE,
  HAZOP_MATRIX,
  INSTRUMENT_PID,
  PARAMS_AND_SAFETY,
  SCOPE_AND_TWI,
} from "@/lib/tool-id"
import type { AiProvider } from "@/server/ai/provider"
import { readAnswer } from "@/server/ai/read-answer"
import { checkScreen } from "@/server/ai-check/check-screen"
import type { ScreenAiAnswer, WarningAdvice } from "@/server/ai-check/schema"
import { changeLimit } from "@/server/limits/change-limit"
import { limitsNow } from "@/server/limits/read-limits"
import {
  DUTY_NOT_IN_BALANCE,
  MAY_RUST,
  NO_CONNECTION_SIZE,
} from "@/workbooks/03D/ai-check"
import { EQUIPMENT } from "@/workbooks/03D/equipment"
import { datasheetsTable } from "@/workbooks/03D/tables"
import {
  CONTROL_IS_NO_SAFEGUARD,
  NOT_TIGHT_ENOUGH,
} from "@/workbooks/03E/ai-check"
import { HAZARDS, IN_REVIEW } from "@/workbooks/03E/hazop-tables"
import { INSTRUMENTS } from "@/workbooks/03E/instrument-tables"
import { PROTECTION_DOES_NOT_FIT } from "@/workbooks/03G/ai-check"

import { handInPhases, type HandedPhase } from "../hand-in-phases"
import { controlPhaseRecords } from "../seed-controls"
import {
  atKnust,
  mensahBonsu,
  type SeedPerson,
  type SeedProject,
  type SeedReview,
  type SeedScreens,
} from "../seed-data"
import { linePhaseRecords } from "../seed-energy-balance"
import {
  equipmentPhaseRecords,
  sampleSiteSupplyLimits,
} from "../seed-equipment"
import {
  factoryLayoutRecords,
  sampleTargetThroughput,
} from "../seed-factory-layout"
import { sampleHazop } from "../seed-hazop"
import { instrumentRecord, sampleInstruments } from "../seed-instruments"
import { fillScreens } from "../seed-screens"
import {
  sampleParamsAndSafety,
  sampleScopeAndTwi,
  standardWorkRecords,
} from "../seed-standard-work"
import { sampleProject, type IdOf } from "../seed-supervisors"
import type { Sample } from "./sample"

// A Studio AI team with three new flour lines, for the AI helper of 03D, 03E and 03G:
// 1. IGA-2026-493   "Flour Line with a Small Washer Motor" (03D open)
// 2. IGA-2026-493-2 "Flour Line with an Open Hazard" (03E open)
// 3. IGA-2026-493-3 "Flour Line with Loose Instructions" (03G open)
// Seeding never calls Anthropic: each written answer goes through the app's own checks.

export const SMALL_MOTOR = "IGA-2026-493"

export const OPEN_HAZARD = "IGA-2026-493-2"

export const LOOSE_INSTRUCTIONS = "IGA-2026-493-3"

const workspace = "Hazard Studio Team 2026"

// "Yaa Boakye" is a supervisor of another sample.
const yaa: SeedPerson = {
  name: "Yaa Ofosuhene",
  email: "hazard.lead@university.example",
  details: atKnust("student", "+233 24 493 4930"),
}

const kojo: SeedPerson = {
  name: "Kojo Mensima",
  email: "hazard.second@university.example",
  details: atKnust("student", "+233 24 493 4931"),
}

const signers: SigningRole[] = ["PL", "DE", "AN"]

const controlSigners: SigningRole[] = ["PL", "AN", "CA"]

type Written = ScreenAiAnswer & { advice: WarningAdvice[] }

const withRow = (
  values: JsonObject,
  table: string,
  place: number,
  cells: JsonObject
): JsonObject => ({
  ...values,
  [table]: tableOf(values, table).map((row, index) =>
    index === place ? { ...row, ...cells } : row
  ),
})

const withValues = (
  records: SeedScreens["records"],
  changed: Readonly<Record<string, JsonObject>>
): SeedScreens["records"] =>
  records.map((record) => ({
    ...record,
    values: changed[record.toolId] ?? record.values,
  }))

// HAZ-01 rests on an alarm of the ordinary controls, and HAZ-06 is not closed.
export const openHazards = withRow(
  withRow(sampleHazop, HAZARDS, 0, { safeguard: "PT-101 low alarm" }),
  HAZARDS,
  5,
  { resS: "5", resL: "2", status: IN_REVIEW }
)

export const looseScope = withRow(
  withRow(sampleScopeAndTwi, "steps", 2, {
    keyPoint: "Run the drum and trim well",
  }),
  "steps",
  5,
  { keyPoint: "Let the inlet get hot before feed" }
)

export const looseSettings = withRow(sampleParamsAndSafety, "safety", 3, {
  ppe: "Nitrile gloves",
})

export const openHazardRecords = (by: SeedPerson) =>
  withValues(
    [
      ...controlPhaseRecords(by).filter(
        ({ toolId }) => toolId !== INSTRUMENT_PID
      ),
      // Without the four tags the sheet has in no list.
      instrumentRecord(by, sampleInstruments),
    ],
    { [HAZOP_MATRIX]: openHazards }
  )

export const looseInstructionRecords = (by: SeedPerson) =>
  withValues(standardWorkRecords(by), {
    [SCOPE_AND_TWI]: looseScope,
    [PARAMS_AND_SAFETY]: looseSettings,
  })

const noteOn = (
  kind: string,
  table: string,
  row: string,
  cell: string,
  quote: string,
  why = ""
): Written["suggestions"][number] => ({
  kind,
  mode: "note",
  table,
  row,
  secondRow: null,
  cells: [{ cell, value: null }],
  why,
  quote,
})

// What an AI would answer on each screen of the three projects.
export const writtenAnswers = {
  [EQUIPMENT_SCHEDULE]: {
    advice: [
      {
        key: "UOP-01",
        advice:
          "Ask the maker of EQ-01 what the drum and the spray pump need together, then size the motor for that.",
      },
    ],
    suggestions: [
      noteOn(MAY_RUST, EQUIPMENT, "EQ-05", "material", "Dewatering Press"),
      noteOn(
        DUTY_NOT_IN_BALANCE,
        EQUIPMENT,
        "EQ-07",
        "duty",
        "345 kg/hr water evap",
        "The peak case evaporates 244.732 kg/hr."
      ),
    ],
  },
  [EQUIPMENT_DATASHEETS]: {
    advice: [],
    suggestions: [
      noteOn(
        NO_CONNECTION_SIZE,
        datasheetsTable.key,
        "DSH-04",
        "interfaces",
        "210 bar Hyd Pack"
      ),
    ],
  },
  [INSTRUMENT_PID]: {
    advice: [],
    suggestions: [
      noteOn(
        NOT_TIGHT_ENOUGH,
        INSTRUMENTS,
        "INS-05",
        "ipRating",
        "Hammer-Mill Variable Frequency Drive"
      ),
    ],
  },
  [HAZOP_MATRIX]: {
    advice: [],
    suggestions: [
      noteOn(
        CONTROL_IS_NO_SAFEGUARD,
        HAZARDS,
        "HAZ-01",
        "safeguard",
        "PT-101 low alarm"
      ),
    ],
  },
  [SCOPE_AND_TWI]: {
    advice: [],
    suggestions: [
      noteOn("vague_word", "steps", "TWI-03", "keyPoint", "trim well"),
      noteOn(
        "missing_number",
        "steps",
        "TWI-06",
        "keyPoint",
        "get hot before feed"
      ),
    ],
  },
  [PARAMS_AND_SAFETY]: {
    advice: [],
    suggestions: [
      noteOn(
        PROTECTION_DOES_NOT_FIT,
        "safety",
        "SAF-04",
        "ppe",
        "Nitrile gloves"
      ),
    ],
  },
} as const satisfies Record<string, Written>

export const writtenProvider = (answer: Written): AiProvider => ({
  model: "sample",
  ask: async ({ schema }) => ({
    answer: readAnswer(schema, JSON.stringify(answer)),
    tokens: { tokensIn: 0, tokensOut: 0 },
  }),
})

// Only while the project is open and nobody checked the screen yet.
async function checkOnce(
  database: Database,
  idOf: IdOf,
  requestId: string,
  toolId: keyof typeof writtenAnswers
): Promise<void> {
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

  if (asked.length === 0) {
    await checkScreen({
      ctx: { database, actor: await idOf(yaa.email) },
      input: { projectId: project.id, toolId },
      provider: writtenProvider(writtenAnswers[toolId]),
    })
  }
}

const equipmentHandedIn: HandedPhase = {
  workbook: "03D",
  roles: signers,
  records: equipmentPhaseRecords(yaa),
  limits: sampleSiteSupplyLimits,
  submitted: 7,
  approved: 6,
}

async function setSupplyLimits(
  database: Database,
  idOf: IdOf,
  projectId: string
) {
  const set = await limitsNow(database, projectId)

  for (const entry of sampleSiteSupplyLimits) {
    if (set[entry.limit] === null) {
      await changeLimit({
        ctx: {
          database,
          actor: await idOf(mensahBonsu.email),
          transport: createFakeTransport(),
        },
        input: { projectId, ...entry },
      })
    }
  }
}

async function reachPhases(database: Database, idOf: IdOf): Promise<void> {
  const reach = (requestId: string, phases: readonly HandedPhase[]) =>
    handInPhases(database, idOf, {
      requestId,
      serviceTrack: "AC-PR-B",
      leader: yaa,
      team: [kojo],
      supervisor: mensahBonsu,
      phases,
    })

  const sized = await reach(SMALL_MOTOR, [])

  if (sized) {
    await setSupplyLimits(database, idOf, sized.projectId)
    await checkOnce(database, idOf, SMALL_MOTOR, EQUIPMENT_SCHEDULE)
    await checkOnce(database, idOf, SMALL_MOTOR, EQUIPMENT_DATASHEETS)
  }

  const controlled = await reach(OPEN_HAZARD, [equipmentHandedIn])

  if (controlled) {
    await fillScreens(
      database,
      {
        projectId: controlled.projectId,
        requestId: OPEN_HAZARD,
        records: openHazardRecords(yaa),
      },
      idOf
    )
    await checkOnce(database, idOf, OPEN_HAZARD, INSTRUMENT_PID)
    await checkOnce(database, idOf, OPEN_HAZARD, HAZOP_MATRIX)
  }

  const instructed = await reach(LOOSE_INSTRUCTIONS, [
    equipmentHandedIn,
    {
      workbook: "03E",
      roles: controlSigners,
      records: controlPhaseRecords(yaa),
      submitted: 5,
      approved: 4,
    },
    {
      workbook: "03F",
      roles: controlSigners,
      records: factoryLayoutRecords(yaa),
      limits: [sampleTargetThroughput],
      submitted: 3,
      approved: 2,
    },
  ])

  if (instructed) {
    await fillScreens(
      database,
      {
        projectId: instructed.projectId,
        requestId: LOOSE_INSTRUCTIONS,
        records: looseInstructionRecords(yaa),
      },
      idOf
    )
    await checkOnce(database, idOf, LOOSE_INSTRUCTIONS, SCOPE_AND_TWI)
    await checkOnce(database, idOf, LOOSE_INSTRUCTIONS, PARAMS_AND_SAFETY)
  }
}

const projectOf = (
  requestId: string,
  name: string,
  problemStatement: string
): SeedProject => ({
  requestId,
  name,
  serviceTrack: "AC-PR-B",
  workspace,
  team: [
    { person: yaa, role: "PL" },
    { person: kojo, role: "DE" },
  ],
  leaderAlso: ["DE", "AN", "CA", "TE"],
  details: {
    problemStatement,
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
})

const flowApproved = (requestId: string): SeedReview => ({
  requestId,
  limits: [],
  releasedBy: yaa,
  submitted: {
    signatures: signers.map((role) => ({ by: yaa, role })),
    by: yaa,
    daysAgo: 10,
  },
  approved: { by: mensahBonsu, daysAgo: 8 },
})

const screenPath = (requestId: string, toolId: string) =>
  `/projects/<the id of ${requestId}, from its tile>/tools/${toolId}`

const requestIds = [SMALL_MOTOR, OPEN_HAZARD, LOOSE_INSTRUCTIONS]

export const hazardAiSample: Sample = {
  people: [yaa, kojo],
  workspaces: [
    { name: workspace, plan: "studio_ai", owner: yaa, members: [kojo] },
  ],
  project: projectOf(
    SMALL_MOTOR,
    "Flour Line with a Small Washer Motor",
    "Farmers around Techiman lose fresh cassava roots within days of the harvest. The flow of a flour line is settled. Choose its machines so that each has the power its share of the work needs."
  ),
  alsoProject: [
    projectOf(
      OPEN_HAZARD,
      "Flour Line with an Open Hazard",
      "A cassava flour line near Techiman has its machines. Choose the instruments that watch it, and find out what can go wrong in each part and what stops it."
    ),
    projectOf(
      LOOSE_INSTRUCTIONS,
      "Flour Line with Loose Instructions",
      "A cassava flour line near Techiman is designed, controlled and laid out, but its operators have never run it. Write down each step, setting and protection so that nobody has to guess."
    ),
  ],
  screens: requestIds.map((requestId) => ({
    requestId,
    records: linePhaseRecords(yaa),
  })),
  reviews: requestIds.map(flowApproved),
  nextScreens: [
    { requestId: SMALL_MOTOR, records: equipmentPhaseRecords(yaa) },
  ],
  more: reachPhases,
  previews: [
    {
      screen: "AI suggestions on Equipment Schedule (RDP-493)",
      loginAs: yaa.email,
      path: screenPath(SMALL_MOTOR, EQUIPMENT_SCHEDULE),
      expect:
        'Top bar has Check with AI, which Site Utility Balance and Utility Infra & Civil do not have. Above the sheet is "AI suggestions, 3": Too little motor power ("UOP-01 has 3 kW of machines. The energy balance gives it 4.5 kW."), May rust in food on EQ-05 and Duty does not match the balance on EQ-07 ("The peak case evaporates 244.732 kg/hr."), each with Dismiss and no Accept. Unit Power of EQ-01 at 4.5 removes the first at once. As supervisor.cl3@university.example it shows the box without buttons. Check light, dark, the keyboard alone and 375px. Reset the database afterwards.',
    },
    {
      screen: "AI suggestions on Equipment Datasheets (RDP-493)",
      loginAs: yaa.email,
      path: screenPath(SMALL_MOTOR, EQUIPMENT_DATASHEETS),
      expect:
        'Shows "AI suggestions, 1": Connection without a size on DSH-04 ("Give the diameter of each connection."), from "210 bar Hyd Pack".',
    },
    {
      screen: "AI suggestions on Instrument & P&ID (RDP-493)",
      loginAs: yaa.email,
      path: screenPath(OPEN_HAZARD, INSTRUMENT_PID),
      expect:
        'Shows "AI suggestions, 2": Tag that does not match, in the words of CHK-05 ("Named, but not in the index: …"), and Not tight enough for washing on INS-05, which is VFD-401. IP Rating of VFD-401 at IP65 removes its note at once. Control & Limits and Safety Closure & SIS have no Check with AI. Reset the database afterwards.',
    },
    {
      screen: "AI suggestions on HAZOP Risk Matrix (RDP-493)",
      loginAs: yaa.email,
      path: screenPath(OPEN_HAZARD, HAZOP_MATRIX),
      expect:
        'Shows "AI suggestions, 2": Risk still too high on HAZ-06 ("HAZ-06 still has a risk of 10. It must be 9 or less.") with the app\'s own advice, and Control is no safeguard on HAZ-01 ("PT-101 low alarm"). Res L of HAZ-06 at 1 removes its warning at once; Check with AI then gives Hazard not closed. Reset the database afterwards.',
    },
    {
      screen: "AI suggestions on Scope & TWI Breakdown (RDP-493)",
      loginAs: yaa.email,
      path: screenPath(LOOSE_INSTRUCTIONS, SCOPE_AND_TWI),
      expect:
        'Shows "AI suggestions, 2": Vague word on TWI-03 ("trim well") and Missing number on TWI-06 ("get hot before feed"). SOP Review & Release has no Check with AI.',
    },
    {
      screen: "AI suggestions on Params PPE & LOTO (RDP-493)",
      loginAs: yaa.email,
      path: screenPath(LOOSE_INSTRUCTIONS, PARAMS_AND_SAFETY),
      expect:
        'Shows "AI suggestions, 2": Hazard without a safety check ("No safety check names HAZ-06.") and Protection does not fit the hazard on SAF-04 ("Nitrile gloves"). HAZ-06 added under HAZOP Ref of any safety check removes the first at once. Reset the database afterwards.',
    },
  ],
}
