import { and, eq } from "drizzle-orm"
import { createFakeTransport } from "@imhogen/engine/email"

import type { Database } from "@/db"
import { aiRequests, projectLimits, type JsonObject } from "@/db/schema"
import type { SigningRole } from "@/lib/phase-signers"
import {
  CAPACITY_BASIS,
  DES_SIMULATION,
  DESIGN_BASIS,
  ENERGY_BALANCE,
  MASS_BALANCE,
  PROCESS_SEQUENCE,
  TAKT_AND_TOC,
  TIME_STUDY,
} from "@/lib/tool-id"
import type { AiProvider } from "@/server/ai/provider"
import { readAnswer } from "@/server/ai/read-answer"
import { checkScreen } from "@/server/ai-check/check-screen"
import type { ScreenAiAnswer, WarningAdvice } from "@/server/ai-check/schema"
import { changeLimit } from "@/server/limits/change-limit"
import { IS_A_SYMPTOM } from "@/workbooks/03B/takt-and-toc-ai"
import { NO_BUFFER, WET_DRY_BASIS } from "@/workbooks/03C/design-basis-ai"
import { BASELINE_NOT_MEASURED } from "@/workbooks/03F/ai-check"

import { handInPhases } from "../hand-in-phases"
import {
  doubtfulBasis,
  doubtfulToc,
  gapBasis,
  gapEnergy,
  gapStreams,
  hiddenWaits,
  roughSimulation,
} from "../process-ai-answers"
import {
  atKnust,
  mensahBonsu,
  type SeedPerson,
  type SeedProject,
  type SeedScreens,
} from "../seed-data"
import { linePhaseRecords } from "../seed-energy-balance"
import {
  factoryLayoutRecords,
  sampleTargetThroughput,
} from "../seed-factory-layout"
import { capacityRecords, mappingRecords } from "../seed-process-phases"
import { fillScreens } from "../seed-screens"
import { sampleProject, type IdOf } from "../seed-supervisors"
import type { Sample } from "./sample"

// A Studio AI team with four cassava lines, whose screens show the warnings and notes of
// AI-04 in process design:
// 1. IGA-2026-492   "Cassava Line with Hidden Waits" (03A open: P1.3 3)
// 2. IGA-2026-492-2 "Cassava Line with Doubtful Times" (03B open: P2.2 3, P2.3 3)
// 3. IGA-2026-492-3 "Flour Line with a Gap in the Water" (03C open: P3.1 1, P3.2 4, P3.3 2)
// 4. IGA-2026-492-4 "Flour Line with a Rough Simulation" (03F open: P6.3 2)
// Seeding never calls Anthropic: each written answer goes through the app's own checks.

export const HIDDEN_WAITS = "IGA-2026-492"

export const DOUBTFUL_TIMES = "IGA-2026-492-2"

export const WATER_GAP = "IGA-2026-492-3"

export const ROUGH_SIMULATION = "IGA-2026-492-4"

const workspace = "Flow Studio Team 2026"

// flow.lead@university.example is the account of RDP-414.
const ama: SeedPerson = {
  name: "Ama Konadu",
  email: "flowstudio.lead@university.example",
  details: atKnust("student", "+233 24 492 4920"),
}

const kofi: SeedPerson = {
  name: "Kofi Larbi",
  email: "flow.second@university.example",
  details: atKnust("student", "+233 24 492 4921"),
}

const signers: SigningRole[] = ["PL", "DE", "AN"]

const projectOf = (
  {
    requestId,
    name,
    problemStatement,
    isNewLine = false,
  }: {
    requestId: string
    name: string
    problemStatement: string
    isNewLine?: boolean
  },
  days: { calendar?: number; asked: number }
): SeedProject => ({
  requestId,
  name,
  serviceTrack: isNewLine ? "AC-PR-B" : "AC-PR-A",
  workspace,
  team: [
    { person: ama, role: "PL" },
    { person: kofi, role: "DE" },
  ],
  leaderAlso: ["AN", "CA", "TE"],
  details: {
    problemStatement,
    academicLevel: "final_year_capstone",
    defenceDate: "2027-04-26",
    durationWeeks: 16,
    output: isNewLine ? "new_line" : "existing_process",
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

const withScreens = (
  records: SeedScreens["records"],
  changed: Readonly<Record<string, JsonObject>>
): SeedScreens["records"] =>
  records.map((record) => ({
    ...record,
    values: changed[record.toolId] ?? record.values,
  }))

type Answer = ScreenAiAnswer & { advice: WarningAdvice[] }

const writtenProvider = (answer: Answer): AiProvider => ({
  model: "sample",
  ask: async ({ schema }) => ({
    answer: readAnswer(schema, JSON.stringify(answer)),
    tokens: { tokensIn: 0, tokensOut: 0 },
  }),
})

const noteOn = (
  kind: string,
  [table, row, cell]: [table: string, row: string, cell: string],
  said: { why: string; quote: string }
): ScreenAiAnswer["suggestions"][number] => ({
  kind,
  mode: "note",
  table,
  row,
  secondRow: null,
  cells: [{ cell, value: null }],
  ...said,
})

const answers: ({ requestId: string; toolId: string } & Answer)[] = [
  {
    requestId: HIDDEN_WAITS,
    toolId: PROCESS_SEQUENCE,
    advice: [
      {
        key: "STP-08",
        advice:
          "Carrying the tubs to the grater does not change the roots. Class STP-08 as NVA, as STP-03 is.",
      },
      {
        key: "STP-04",
        advice:
          "Time how long the washed roots of STP-04 lie before the peeler takes them.",
      },
      {
        key: "waits",
        advice:
          "STP-12 and STP-06 stand beside the press and the peeler. Time those two stations first.",
      },
    ],
    suggestions: [],
  },
  {
    requestId: DOUBTFUL_TIMES,
    toolId: TIME_STUDY,
    advice: [
      {
        key: "WS-02",
        advice:
          "Watch one change of batch at the washer. Emptying the drum and rinsing the mud out takes time.",
      },
      {
        key: "WS-04",
        advice:
          "Ask the operator of WS-04 whether mash with coarse pieces was grated again, and count those batches.",
      },
      {
        key: "WS-04-b",
        advice:
          "The grater stands still for most of its time. Note what it waits for before you look at its speed.",
      },
    ],
    suggestions: [],
  },
  {
    requestId: DOUBTFUL_TIMES,
    toolId: TAKT_AND_TOC,
    advice: [
      {
        key: "WS-03",
        advice:
          "Tubers pile up before the trim tables. Look at what the peeler leaves for the trimmers, and add a finding for WS-03.",
      },
      {
        key: "TOC-03",
        advice:
          "The queue of WS-04 says that it waits on WS-03. Look at WS-03 before you change the grater.",
      },
    ],
    suggestions: [
      noteOn(IS_A_SYMPTOM, ["findings", "TOC-03", "classification"], {
        why: "The root cause says that WS-03 starves the grater, so WS-04 only waits.",
        quote: "Grater is starved by upstream WS-03",
      }),
    ],
  },
  {
    requestId: WATER_GAP,
    toolId: DESIGN_BASIS,
    advice: [],
    suggestions: [
      noteOn(NO_BUFFER, ["unitOperations", "UOP-04", "buffer"], {
        why: "The press gives its cake in batches, and the dryer after it needs a steady feed.",
        quote: "falls straight into the dryer feed",
      }),
    ],
  },
  {
    requestId: WATER_GAP,
    toolId: MASS_BALANCE,
    advice: [
      {
        key: "S-11",
        advice:
          "Compare the water of S-11 with that of S-08 before it and S-09 after it.",
      },
      {
        key: "UOP-02",
        advice:
          "Follow the water from S-08 into S-04 and S-11. One of the two leaves with too little.",
      },
      {
        key: "UOP-03",
        advice:
          "The grater adds no water, so S-11 and S-09 must hold the same.",
      },
    ],
    suggestions: [
      noteOn(WET_DRY_BASIS, ["streams", "S-07", "notes"], {
        why: "On wet basis S-07 has 12.0%.",
        quote: "13.6% moisture on dry basis",
      }),
    ],
  },
  {
    requestId: WATER_GAP,
    toolId: ENERGY_BALANCE,
    advice: [
      {
        key: "UOP-03",
        advice:
          "The motor and the bearings of the hammer mill get warm. Estimate what UOP-03 loses there.",
      },
      {
        key: "UOP-05",
        advice:
          "More leaves the dryer than goes in. Check the Thermal Heat In of UOP-05 against its burner.",
      },
    ],
    suggestions: [],
  },
  {
    requestId: ROUGH_SIMULATION,
    toolId: DES_SIMULATION,
    advice: [
      {
        key: "CAL-03",
        advice:
          "Count how many batches wait at the press in the model, and compare the buffer there.",
      },
    ],
    suggestions: [
      noteOn(BASELINE_NOT_MEASURED, ["calibration", "CAL-04", "source"], {
        why: "The lead time was guessed, so the model has nothing to be judged against.",
        quote: "A guess by the shift leader",
      }),
    ],
  },
]

// One check for each screen, and none where somebody asked already.
async function seedChecks(database: Database, idOf: IdOf) {
  for (const { requestId, toolId, ...answer } of answers) {
    const project = await sampleProject(database, requestId)

    if (project?.status !== "active") {
      continue
    }

    const asked = await database
      .select({ id: aiRequests.id })
      .from(aiRequests)
      .where(
        and(eq(aiRequests.projectId, project.id), eq(aiRequests.toolId, toolId))
      )

    if (asked.length === 0) {
      await checkScreen({
        ctx: { database, actor: await idOf(ama.email) },
        input: { projectId: project.id, toolId },
        provider: writtenProvider(answer),
      })
    }
  }
}

const shared = {
  serviceTrack: "AC-PR-A",
  leader: ama,
  team: [kofi],
  supervisor: mensahBonsu,
} as const

async function reachLaterPhases(
  database: Database,
  idOf: IdOf
): Promise<void> {
  const timed = await handInPhases(database, idOf, {
    ...shared,
    requestId: DOUBTFUL_TIMES,
    phases: [
      {
        workbook: "03A",
        roles: signers,
        records: mappingRecords(ama),
        submitted: 4,
        approved: 2,
      },
    ],
  })

  if (timed) {
    await fillScreens(
      database,
      {
        projectId: timed.projectId,
        requestId: DOUBTFUL_TIMES,
        records: withScreens(capacityRecords(ama), {
          [CAPACITY_BASIS]: doubtfulBasis,
          [TAKT_AND_TOC]: doubtfulToc,
        }),
      },
      idOf
    )
  }

  const simulated = await handInPhases(database, idOf, {
    ...shared,
    requestId: ROUGH_SIMULATION,
    phases: [
      {
        workbook: "03A",
        roles: signers,
        records: mappingRecords(ama),
        submitted: 9,
        approved: 7,
      },
      {
        workbook: "03B",
        roles: signers,
        records: capacityRecords(ama),
        submitted: 4,
        approved: 2,
      },
    ],
  })

  if (simulated) {
    const { projectId } = simulated

    await fillScreens(
      database,
      {
        projectId,
        requestId: ROUGH_SIMULATION,
        records: withScreens(factoryLayoutRecords(ama), {
          [DES_SIMULATION]: roughSimulation,
        }),
      },
      idOf
    )

    // Only once, so a limit somebody changed since stays.
    const [set] = await database
      .select({ limit: projectLimits.limit })
      .from(projectLimits)
      .where(
        and(
          eq(projectLimits.projectId, projectId),
          eq(projectLimits.limit, sampleTargetThroughput.limit)
        )
      )

    if (!set) {
      await changeLimit({
        ctx: {
          database,
          actor: await idOf(mensahBonsu.email),
          transport: createFakeTransport(),
        },
        input: { projectId, ...sampleTargetThroughput },
      })
    }
  }

  await seedChecks(database, idOf)
}

const screenPath = (requestId: string, toolId: string) =>
  `/projects/<the id of ${requestId}, from its tile>/tools/${toolId}`

export const processAiSample: Sample = {
  people: [ama, kofi],
  workspaces: [
    { name: workspace, plan: "studio_ai", owner: ama, members: [kofi] },
  ],
  project: projectOf(
    {
      requestId: HIDDEN_WAITS,
      name: "Cassava Line with Hidden Waits",
      problemStatement:
        "A cassava workshop near Techiman takes most of a day to turn a batch of roots into dewatered cake. Find out where the batches wait, and which steps add nothing.",
    },
    { asked: 0 }
  ),
  alsoProject: [
    projectOf(
      {
        requestId: DOUBTFUL_TIMES,
        name: "Cassava Line with Doubtful Times",
        problemStatement:
          "A cassava workshop near Techiman makes less than half of what its buyers ask for. Time every station, and find the one that holds the line up.",
      },
      { calendar: 6, asked: 7 }
    ),
    projectOf(
      {
        requestId: WATER_GAP,
        name: "Flour Line with a Gap in the Water",
        problemStatement:
          "Farmers around Techiman lose fresh cassava roots within days of the harvest. Design a line that turns 1,000 kg of roots an hour into dry flour, and account for all of its water and heat.",
        isNewLine: true,
      },
      { asked: 0 }
    ),
    projectOf(
      {
        requestId: ROUGH_SIMULATION,
        name: "Flour Line with a Rough Simulation",
        problemStatement:
          "A cassava flour line near Techiman wants a second press. Simulate the line before anything is bought, with a model that matches the floor.",
      },
      { calendar: 11, asked: 12 }
    ),
  ],
  screens: [
    {
      requestId: HIDDEN_WAITS,
      records: withScreens(mappingRecords(ama), {
        [PROCESS_SEQUENCE]: hiddenWaits,
      }),
    },
    {
      requestId: WATER_GAP,
      records: withScreens(linePhaseRecords(ama), {
        [DESIGN_BASIS]: gapBasis,
        [MASS_BALANCE]: gapStreams,
        [ENERGY_BALANCE]: gapEnergy,
      }),
    },
  ],
  reviews: [
    { requestId: HIDDEN_WAITS, limits: [], releasedBy: ama },
    { requestId: WATER_GAP, limits: [], releasedBy: ama },
  ],
  more: reachLaterPhases,
  previews: [
    {
      screen: "AI suggestions on Process Sequence & VSM (RDP-492)",
      loginAs: ama.email,
      path: screenPath(HIDDEN_WAITS, PROCESS_SEQUENCE),
      expect:
        'Check with AI in the top bar, and "AI suggestions, 3" above the sheet: No waiting time on STP-04, Moving or storing is no value on STP-08 ("STP-08 is Transport and is classed as VA.") and Longest waits ("STP-12 20 min, STP-06 18 min, STP-02 10 min."), each with Dismiss and no Accept. STP-08 on NVA takes its warning away, and Longest waits then names it third with 12 min. 5 as the wait of STP-04 takes that warning away. As supervisor.cl3@university.example the box has no buttons. Check light, dark, the keyboard alone and 375px. Reset the database afterwards.',
    },
    {
      screen: "AI suggestions on Time Study & OEE (RDP-492)",
      loginAs: ama.email,
      path: screenPath(DOUBTFUL_TIMES, TIME_STUDY),
      expect:
        '"AI suggestions, 3": No setup time on WS-02, No batch lost on WS-04 ("13 of 13 were good.") and Weakest station on WS-04 ("WS-04 has the lowest OEE, 27.4%. The target is 65%. Its lowest part is performance, 31.7%."). 12 good batches for WS-04 take No batch lost away, and Weakest station says 25.3%. Capacity Basis has no Check with AI. Reset the database afterwards.',
    },
    {
      screen: "AI suggestions on Takt vs Cycle & TOC (RDP-492)",
      loginAs: ama.email,
      path: screenPath(DOUBTFUL_TIMES, TAKT_AND_TOC),
      expect:
        '"AI suggestions, 3": Over takt, and not explained on WS-03 ("WS-03 takes 35 min, above the takt of 25 min, and no finding names it."), Not a constraint on TOC-03 and, from the AI, This is a symptom on TOC-03 ("Grater is starved by upstream WS-03"). TOC-02 back on WS-03 takes the first away. TOC-03 on Downstream Symptom takes the other two away. Reset the database afterwards.',
    },
    {
      screen: "AI suggestions on Design Basis & BFD (RDP-492)",
      loginAs: ama.email,
      path: screenPath(WATER_GAP, DESIGN_BASIS),
      expect:
        '"AI suggestions, 1": No room between batch and steady flow on the buffer of UOP-04 ("falls straight into the dryer feed"). It goes once that buffer is typed anew.',
    },
    {
      screen: "AI suggestions on Mass Balance Streams (RDP-492)",
      loginAs: ama.email,
      path: screenPath(WATER_GAP, MASS_BALANCE),
      expect:
        '"AI suggestions, 4": Same gap on both sides on S-11 ("S-11 runs from UOP-02 to UOP-03, and both miss 20 kg/hr of water."), Does not balance for UOP-02 ("water is 2.907% off, 688 kg/hr in and 668 kg/hr out.") and UOP-03 (3.534%), and Wet and dry basis on the notes of S-07. 586 as the water of S-11 takes the first three away at once. Dismissing the warning of UOP-02 leaves that of UOP-03. Check 375px. Reset the database afterwards.',
    },
    {
      screen: "AI suggestions on Energy & Sensitivity (RDP-492)",
      loginAs: ama.email,
      path: screenPath(WATER_GAP, ENERGY_BALANCE),
      expect:
        '"AI suggestions, 2": No loss on UOP-03 ("UOP-03 loses no energy.") and Does not balance on UOP-05 ("6.689% off, 149.5 kW in and 159.5 kW out."). MEB Summary & Parity has no Check with AI.',
    },
    {
      screen: "AI suggestions on DES Calibration & Sim (RDP-492)",
      loginAs: ama.email,
      path: screenPath(ROUGH_SIMULATION, DES_SIMULATION),
      expect:
        '"AI suggestions, 2": Simulation is off on CAL-03 ("CAL-03 is 14.29% off. The limit is 5%.") and Baseline was not measured on CAL-04 ("A guess by the shift leader"). 4.3 for CAL-03 takes its warning away. After Dismiss on the note and another source with the word "guess", Check with AI without a key gives one note. Space & Hygiene SLP and Layout Trade-Off have no Check with AI. Reset the database afterwards.',
    },
  ],
}
