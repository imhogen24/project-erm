import { commentTablesOf } from "@imhogen/engine/comments/comment-rows"
import type { JsonObject } from "@imhogen/engine/db/schema"
import type { DocumentControl } from "@imhogen/engine/document-control"
import type { ToolState } from "@imhogen/engine/projects/projects"
import {
  withIdsGivenBy,
  withoutUnusedCells,
} from "@imhogen/engine/records/kept-ids"
import type { ToolDefinition } from "@imhogen/engine/tools/define-tool"
import { getTool } from "@imhogen/engine/tools/registry"
import type { ShownThread } from "@imhogen/ui/components/comment-threads"
import { headingOf } from "@imhogen/ui/lib/headings"

import type { CheckResult } from "@/db/project-lists"
import type { Role } from "@/db/schema"
import type { SignOff } from "@/components/phases/phase-boxes"
import { demoDrawing } from "@/lib/demo-files"
import { faceInitials } from "@/lib/face-initials"
import { gateOf } from "@/lib/gates"
import { withLimitedRows } from "@/lib/limited-rows"
import { screensRead, type Around } from "@/lib/live-values"
import { checksOf } from "@/lib/phase-checks"
import { phaseSigners, signerTitle } from "@/lib/phase-signers"
import type { ShownPhaseState } from "@/lib/phase-state"
import type { PhaseTree } from "@/lib/phase-tree"
import { academicLevelNames } from "@/lib/project-fields"
import {
  limitOf,
  limitsFrom,
  withUnit,
  type LimitsNow,
} from "@/lib/project-limits"
import { DEMO_PROJECT_ID, phasePath, toolPath } from "@/lib/project-paths"
import {
  phaseOfRoute,
  phaseTitle,
  routes,
  type Phase,
} from "@/lib/project-routes"
import { noteOfPhase } from "@/lib/road-progress"
import { roleNames, roleTitle } from "@/lib/role-names"
import { screenWithGivenLists } from "@/lib/screen-lists"
import {
  BELIEVE_AND_PUGH,
  CONCEPT_SYNTHESIS,
  CYCLE_PLAN,
  DESIGN_BRIEF,
  ENV_REG_REQS,
  FUNCTION_STRUCTURE,
  LIFE_PHASE_ANALYSIS,
  LIFE_PHASE_REQS,
  MASTER_SPEC,
  MORPH_MATRIX,
  ORGANS,
  PLAN_AND_STRATEGY,
  SYSTEM_REQS,
  TRANSFORMATION,
} from "@/lib/tool-id"
// Register all tools and the app definition without touching the database.
import "@/lib/tools"
import {
  sampleBrief,
  sampleCycles,
  sampleLifePhases,
  samplePlan,
} from "@/samples/brief"
import { sampleChoice, sampleSynthesis } from "@/samples/concept-choice"
import {
  sampleFunctions,
  sampleMatrix,
  sampleOrgans,
  sampleTransformation,
} from "@/samples/concepts"
import {
  sampleEnvRegReqs,
  sampleLifePhaseReqs,
  sampleSpec,
  sampleSystemReqs,
} from "@/samples/spec"

// Fixed data for the public /demo project. Never reads the database.

export type DemoWorkbook = "02A" | "02B"

export const DEMO_TITLE = "Automated Cassava Peeler & Grater Prototype"

export const DEMO_TRACK = "AC-PD" as const

export const DEMO_PROBLEM =
  "Design and test a safe, high-throughput cassava peeling and grating machine for small-scale processors."

export const DEMO_LEVEL = academicLevelNames.final_year_capstone

export const DEMO_LIMITS: LimitsNow = limitsFrom({
  budget_cap: 4800,
  max_dry_mass: 65,
})

export const DEMO_BUDGET_CAP = withUnit(limitOf("budget_cap"), 4800)

export const DEMO_MAX_DRY_MASS = withUnit(limitOf("max_dry_mass"), 65)

export const DEMO_SUPERVISOR = "Dr. K. Mensah-Bonsu"

export type DemoMember = {
  name: string
  roles: readonly Role[]
  roleText: string
}

export const DEMO_TEAM: readonly DemoMember[] = [
  {
    name: "Kwaku Boateng",
    roles: ["PL", "TE"],
    roleText: [roleTitle("PL"), roleTitle("TE")].join(", "),
  },
  {
    name: "Esi Mansah",
    roles: ["DE"],
    roleText: roleTitle("DE"),
  },
  {
    name: "Yaw Frimpong",
    roles: ["AN"],
    roleText: roleTitle("AN"),
  },
  {
    name: "Abena Darkoa",
    roles: ["CA"],
    roleText: roleTitle("CA"),
  },
  {
    name: DEMO_SUPERVISOR,
    roles: ["SUP"],
    roleText: roleNames.SUP,
  },
]

const TARGET_DATES = new Map<number, string>([
  [1, "2027-01-18"],
  [2, "2027-02-01"],
  [3, "2027-02-15"],
  [4, "2027-03-01"],
  [5, "2027-03-15"],
  [6, "2027-04-05"],
  [7, "2027-04-26"],
])

const PHASE_STATES = new Map<string, ShownPhaseState>([
  ["02A", "approved"],
  ["02B", "open"],
])

export const isDemoWorkbook = (workbook: string): workbook is DemoWorkbook =>
  workbook === "02A" || workbook === "02B"

export type DemoOverviewPhase = {
  phase: Phase
  state: ShownPhaseState
  targetDate: string
  isOpened: boolean
}

export const DEMO_PHASES: readonly DemoOverviewPhase[] = routes[
  DEMO_TRACK
].phases.map((phase) => ({
  phase,
  state: PHASE_STATES.get(phase.workbook) ?? "not_open",
  targetDate: TARGET_DATES.get(phase.number)!,
  isOpened: isDemoWorkbook(phase.workbook),
}))

type ScreenEntry = {
  toolId: string
  workbook: DemoWorkbook
  leadRole: Role
  raw: JsonObject
}

const rawScreens: readonly ScreenEntry[] = [
  {
    toolId: DESIGN_BRIEF,
    workbook: "02A",
    leadRole: "PL",
    raw: { ...sampleBrief, contextDiagram: demoDrawing("system-boundary") },
  },
  {
    toolId: LIFE_PHASE_ANALYSIS,
    workbook: "02A",
    leadRole: "DE",
    raw: sampleLifePhases,
  },
  {
    toolId: LIFE_PHASE_REQS,
    workbook: "02A",
    leadRole: "DE",
    raw: sampleLifePhaseReqs,
  },
  {
    toolId: SYSTEM_REQS,
    workbook: "02A",
    leadRole: "DE",
    raw: sampleSystemReqs,
  },
  {
    toolId: ENV_REG_REQS,
    workbook: "02A",
    leadRole: "AN",
    raw: sampleEnvRegReqs,
  },
  {
    toolId: MASTER_SPEC,
    workbook: "02A",
    leadRole: "PL",
    raw: sampleSpec,
  },
  {
    toolId: PLAN_AND_STRATEGY,
    workbook: "02A",
    leadRole: "PL",
    raw: samplePlan,
  },
  {
    toolId: CYCLE_PLAN,
    workbook: "02A",
    leadRole: "PL",
    raw: sampleCycles,
  },
  {
    toolId: TRANSFORMATION,
    workbook: "02B",
    leadRole: "DE",
    raw: {
      ...sampleTransformation,
      processDiagram: demoDrawing("transformation-process"),
    },
  },
  {
    toolId: FUNCTION_STRUCTURE,
    workbook: "02B",
    leadRole: "DE",
    raw: {
      ...sampleFunctions,
      blockDiagram: demoDrawing("function-structure"),
    },
  },
  {
    toolId: MORPH_MATRIX,
    workbook: "02B",
    leadRole: "DE",
    raw: sampleMatrix,
  },
  {
    toolId: CONCEPT_SYNTHESIS,
    workbook: "02B",
    leadRole: "DE",
    raw: {
      ...sampleSynthesis,
      conceptSketches: demoDrawing("concept-sketches"),
    },
  },
  {
    toolId: BELIEVE_AND_PUGH,
    workbook: "02B",
    leadRole: "DE",
    raw: sampleChoice,
  },
  {
    toolId: ORGANS,
    workbook: "02B",
    leadRole: "DE",
    raw: {
      ...sampleOrgans,
      arrangementSketch: demoDrawing("spatial-arrangement"),
      organSchematic: demoDrawing("organ-structure"),
    },
  },
]

export const DEMO_TOOL_IDS: readonly string[] = rawScreens.map(
  ({ toolId }) => toolId
)

type PreparedScreen = {
  toolId: string
  workbook: DemoWorkbook
  name: string
  leadRole: Role
  state: ToolState
  values: JsonObject
  tool: ToolDefinition
}

let cachedScreens: ReadonlyMap<string, PreparedScreen> | undefined

// Materialises the 14 demo screens once in memory, assigning kept IDs and
// trimming unused cells exactly as saveDraft does on a real project.
function preparedScreens(): ReadonlyMap<string, PreparedScreen> {
  if (cachedScreens) {
    return cachedScreens
  }

  const map = new Map<string, PreparedScreen>()

  for (const { toolId, workbook, leadRole, raw } of rawScreens) {
    const tool = getTool(toolId)

    if (!tool) {
      throw new Error(`Demo screen ${toolId} is not registered`)
    }

    const withIds = withIdsGivenBy(tool, undefined, raw)
    const values = withoutUnusedCells(toolId, withIds)

    map.set(toolId, {
      toolId,
      workbook,
      name: tool.name,
      leadRole,
      state: workbook === "02A" ? "locked" : "draft",
      values,
      tool,
    })
  }

  cachedScreens = map

  return map
}

export function demoAnswersByTool(): ReadonlyMap<string, JsonObject> {
  return new Map(
    [...preparedScreens().entries()].map(([toolId, { values }]) => [
      toolId,
      values,
    ])
  )
}

function demoRecordObject(): Readonly<Record<string, JsonObject>> {
  return Object.fromEntries(demoAnswersByTool())
}

const firstWithRole = (role: Role) =>
  DEMO_TEAM.find((member) => member.roles.includes(role))

const P1_STARTED = new Date("2027-01-04T09:00:00.000Z")

const P1_STUDENT_SIGNED = new Date("2027-01-14T16:00:00.000Z")

const P1_APPROVED = new Date("2027-01-15T14:00:00.000Z")

const P2_STARTED = new Date("2027-01-18T09:00:00.000Z")

function controlFor(workbook: DemoWorkbook, leadRole: Role): DocumentControl {
  const preparer = firstWithRole(leadRole)

  return {
    requestId: "",
    preparedBy: preparer
      ? {
          personId: `demo-${leadRole.toLowerCase()}`,
          name: preparer.name,
          role: leadRole,
          department: null,
        }
      : null,
    checkedBy: {
      personId: "demo-sup",
      name: DEMO_SUPERVISOR,
      role: "SUP",
      department: null,
    },
    startedAt: workbook === "02A" ? P1_STARTED : P2_STARTED,
    checkedAt: workbook === "02A" ? P1_APPROVED : null,
    approvedAt: workbook === "02A" ? P1_APPROVED : null,
    completedAt: workbook === "02A" ? P1_APPROVED : null,
    durationSeconds: null,
    iteration: 1,
  }
}

const DEMO_COMMENTS = new Map<string, ShownThread[]>([
  [
    MASTER_SPEC,
    [
      {
        id: "demo-comment-ds014",
        authorName: DEMO_SUPERVISOR,
        authorInitials: faceInitials(DEMO_SUPERVISOR),
        authorRole: "SUP",
        body: "@Abena Darkoa will this fit through a workshop door with the hopper on?",
        mentions: ["Abena Darkoa"],
        createdAt: "2027-01-13T10:15:00.000Z",
        row: {
          field: "specifications",
          key: "DS-014",
          name: "DS-014",
          table: headingOf("Master design specification"),
          isThere: true,
        },
        resolved: false,
        resolvedByName: null,
        replies: [
          {
            id: "demo-reply-ds014",
            authorName: "Abena Darkoa",
            authorRole: "CA",
            body: "The hopper lifts off, and the body is 800 mm wide.",
            mentions: [],
            createdAt: "2027-01-13T11:40:00.000Z",
          },
        ],
      },
    ],
  ],
  [
    BELIEVE_AND_PUGH,
    [
      {
        id: "demo-comment-rskc4",
        authorName: DEMO_SUPERVISOR,
        authorInitials: faceInitials(DEMO_SUPERVISOR),
        authorRole: "SUP",
        body: "What slope does wet mash need before it slides? Close this risk once you have tried it.",
        mentions: [],
        createdAt: "2027-01-24T09:30:00.000Z",
        row: {
          field: "risks",
          key: "RSK-C4",
          name: "RSK-C4",
          table: headingOf("Concept risk & hypothesis register"),
          isThere: true,
        },
        resolved: false,
        resolvedByName: null,
        replies: [
          {
            id: "demo-reply-rskc4",
            authorName: "Abena Darkoa",
            authorRole: "CA",
            body: "We will test 42 and 45 degrees with wet mash this week.",
            mentions: [],
            createdAt: "2027-01-24T11:05:00.000Z",
          },
        ],
      },
    ],
  ],
])

export function demoPhaseTree(): PhaseTree {
  const screens = [...preparedScreens().values()]

  return {
    newest: "02B",
    workbooks: routes[DEMO_TRACK].phases.map((phase) => {
      const { name, workbook } = phase
      const opened = isDemoWorkbook(workbook)
      const state = PHASE_STATES.get(workbook) ?? "not_open"

      return {
        id: workbook,
        label: name,
        title: phaseTitle(phase),
        state,
        note: noteOfPhase({
          track: DEMO_TRACK,
          opened: routes[DEMO_TRACK].phases.map((each) => ({
            workbook: each.workbook,
            state: PHASE_STATES.get(each.workbook) ?? "not_open",
            isThesisOnly: false,
          })),
          phase,
          screens: screens.flatMap((screen) =>
            screen.workbook === workbook
              ? [{ isStarted: screen.state !== "notStarted" }]
              : []
          ),
        }),
        page: opened
          ? {
              href: phasePath(DEMO_PROJECT_ID, workbook),
              label: "Checks and sign-off",
            }
          : undefined,
        tools: opened
          ? screens.flatMap((screen) =>
              screen.workbook === workbook
                ? [
                    {
                      toolId: screen.toolId,
                      name: screen.name,
                      state: screen.state,
                      open: true,
                      access: true,
                    },
                  ]
                : []
            )
          : [],
      }
    }),
  }
}

export type DemoPhaseView = {
  phase: Phase
  workbook: DemoWorkbook
  state: ShownPhaseState
  targetDate: string
  screens: { toolId: string; name: string; state: ToolState; wrong: number }[]
  checks: CheckResult[]
  releases: {
    id: string
    deliverable: string
    owner: string
    isChecked: boolean
  }[]
  signOffs: SignOff[]
}

export function demoPhaseView(workbook: DemoWorkbook): DemoPhaseView {
  const phase = phaseOfRoute(DEMO_TRACK, workbook)!
  const state: ShownPhaseState = workbook === "02A" ? "approved" : "open"
  const isApproved = state === "approved"

  const screens = [...preparedScreens().values()].flatMap((screen) =>
    screen.workbook === workbook
      ? [
          {
            toolId: screen.toolId,
            name: screen.name,
            state: screen.state,
            wrong: 0,
          },
        ]
      : []
  )

  const checks = checksOf(workbook, demoRecordObject(), DEMO_LIMITS, screens)
  const gate = gateOf(workbook)

  const releases = gate.releases.map((row) => ({ ...row, isChecked: true }))

  const studentSignOffs: SignOff[] = phaseSigners[workbook].map((roles) => {
    const holders = DEMO_TEAM.flatMap((member) =>
      roles.some((role) => member.roles.includes(role)) ? [member.name] : []
    )

    return {
      key: roles.join("-"),
      role: signerTitle(roles),
      names: holders,
      signsFor: roles.flatMap((role) => gate.signsFor[role] ?? [])[0] ?? "-",
      decision: isApproved ? "Approved" : "Pending",
      isChanged: false,
      date: isApproved ? P1_STUDENT_SIGNED : undefined,
    }
  })

  const supervisorSignOff: SignOff = {
    key: "SUP",
    role: "SUP Supervisor",
    names: [DEMO_SUPERVISOR],
    signsFor: "-",
    decision: isApproved ? "Approved" : "Pending",
    isChanged: false,
    date: isApproved ? P1_APPROVED : undefined,
  }

  return {
    phase,
    workbook,
    state,
    targetDate: TARGET_DATES.get(phase.number)!,
    screens,
    checks,
    releases,
    signOffs: [...studentSignOffs, supervisorSignOff],
  }
}

export type DemoScreenView = {
  toolId: string
  recordId: string
  tool: ToolDefinition
  values: JsonObject
  around: Around
  state: ToolState
  control: DocumentControl
  threads: ShownThread[]
  tables: string[]
}

// The link to the comment on one row, as a notification's leads to it.
export function demoCommentPath(toolId: string, rowKey: string): string {
  const thread = DEMO_COMMENTS.get(toolId)?.find(
    ({ row }) => row?.key === rowKey
  )

  if (!thread) {
    throw new Error(`No demo comment on ${rowKey} of ${toolId}`)
  }

  return `${toolPath(DEMO_PROJECT_ID, toolId)}#comment-${thread.id}`
}

export async function demoScreenView(
  toolId: string
): Promise<DemoScreenView | undefined> {
  const entry = preparedScreens().get(toolId)

  if (!entry) {
    return undefined
  }

  const answers = demoAnswersByTool()
  const listed = await screenWithGivenLists(entry.tool, answers)
  const tool = withLimitedRows(listed, DEMO_LIMITS)

  const around: Around = {
    limits: DEMO_LIMITS,
    records: Object.fromEntries(
      screensRead(toolId).map((id) => [id, answers.get(id)])
    ),
  }

  return {
    toolId,
    recordId: `demo-${toolId}`,
    tool,
    values: entry.values,
    around,
    state: entry.state,
    control: controlFor(entry.workbook, entry.leadRole),
    threads: DEMO_COMMENTS.get(toolId) ?? [],
    tables: commentTablesOf(toolId),
  }
}
