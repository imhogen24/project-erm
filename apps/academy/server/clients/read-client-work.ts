import { getApp } from "@imhogen/engine/app-definition"
import type { ActionContext } from "@imhogen/engine/context"
import type { JsonObject } from "@imhogen/engine/db/schema"
import { FileNotFoundError } from "@imhogen/engine/files/files"
import { unsafeSendStoredFile } from "@imhogen/engine/files/send-record-file"
import type { Storages } from "@imhogen/engine/files/storage"
import type { Reader } from "@imhogen/engine/permissions"
import {
  toolAsShown,
  withoutInternalValues,
} from "@imhogen/engine/records/shown-fields"
import type { ToolDefinition } from "@imhogen/engine/tools/define-tool"
import { getTool } from "@imhogen/engine/tools/registry"
import { servesTrack } from "@imhogen/engine/workflow/tracks"
import { and, eq } from "drizzle-orm"
import type { NextResponse } from "next/server"

import { projectPhases, type ServiceTrack } from "@/db/schema"
import type { Workbook } from "@/db/workbook-list"
import { basisValue } from "@/lib/design-basis"
import type { ApprovedFigures } from "@/lib/des-simulation"
import { energyBalanceOf, seasonalCasesOf } from "@/lib/energy-balance"
import { peakText } from "@/lib/equipment"
import { withLimitedRows } from "@/lib/limited-rows"
import {
  peakLineOf,
  showsApprovedFigures,
  showsCustomMachines,
  winnerLineOf,
  type Around,
} from "@/lib/live-values"
import { closureLimitOf, streamsOf } from "@/lib/mass-balance"
import { figuresOf, stepsOf } from "@/lib/process-steps"
import { dayOf } from "@/lib/project-calendar"
import { phaseTitle, routeName, routes } from "@/lib/project-routes"
import { timedLine } from "@/lib/timed-line"
import {
  CAPACITY_BASIS,
  DESIGN_BASIS,
  ENERGY_BALANCE,
  MASS_BALANCE,
  PROCESS_SEQUENCE,
  TIME_STUDY,
} from "@/lib/tool-id"
import { approvalsInForce } from "@/server/phases/approvals"
import { aroundThen } from "@/server/phases/around-screen"
import { withOtherScreens } from "@/server/phases/other-screens"
import { screensOf } from "@/server/phases/phase-work"
import { shownOf } from "@/server/phases/shown-screen"
import { projectNotFound } from "@/server/projects/project-errors"
import { hasTestPlan } from "@/server/test-plan/plan-state"
import {
  answersInForce,
  winnerIn,
  wordsOf,
  type InForce,
} from "@/server/thesis/approved-work"

import { openAsClient } from "./open-as-client"

export type ShownClientPhase = {
  project: { id: string; title: string }
  phase: {
    workbook: Workbook
    name: string
    state: "approved" | "approved_thesis_only"
    version: number
    approvedOn: string | null
    approvedBy: string | null
  }
  screens: { toolId: string; name: string }[]
}

// Only what the client's screen page needs, chosen by name so drafts, comments,
// reviews, change reasons, check results, signatures, emails and record IDs
// never reach the browser.
export type ShownClientScreen = {
  project: { id: string; title: string; code: string; route: string }
  phase: {
    workbook: Workbook
    name: string
    state: "approved" | "approved_thesis_only"
    version: number
    approvedOn: string | null
    isThesisOnly: boolean
  }
  tool: ToolDefinition
  values: JsonObject
  around: Around
}

const isLinkedPart = (toolId: string, field: ToolDefinition["fields"][number]) =>
  (field.type === "table" && field.rowsFrom?.given === true) ||
  (showsCustomMachines(toolId) && field.key === "customMachines")

// Leaves out tables whose rows come from linked projects (such as finished
// custom machines), because a client is not invited to those projects.
function withoutLinkedFields(tool: ToolDefinition): ToolDefinition {
  const fields = tool.fields.filter((field) => !isLinkedPart(tool.id, field))

  return fields.length === tool.fields.length ? tool : { ...tool, fields }
}

function withoutLinkedValues(
  tool: ToolDefinition,
  payload: JsonObject
): JsonObject {
  const dropped = new Set(
    tool.fields
      .filter((field) => isLinkedPart(tool.id, field))
      .map(({ key }) => key)
  )

  if (dropped.size === 0) {
    return payload
  }

  return Object.fromEntries(
    Object.entries(payload).filter(([key]) => !dropped.has(key))
  )
}

// The peak wet-season line worked out from the approved 03C answers in force,
// never from a draft.
async function peakIn(inForce: readonly InForce[]): Promise<string> {
  const linePhase = inForce.find(({ phase }) => phase.workbook === "03C")

  if (!linePhase?.limits) {
    return peakText(undefined)
  }

  const p31 = linePhase.answers.get(DESIGN_BASIS)
  const p32 = linePhase.answers.get(MASS_BALANCE)
  const p33 = linePhase.answers.get(ENERGY_BALANCE)

  if (!p31 || !p32 || !p33) {
    return peakText(undefined)
  }

  const limits = await linePhase.limits()
  const streams = streamsOf(p32, p31).filter((stream) => stream.isFinished)

  const energy = energyBalanceOf(
    p33,
    p31,
    p32,
    closureLimitOf(limits),
    streams
  )

  const seasonal = seasonalCasesOf(p33, p31, p32, limits, { streams, energy })

  return peakText(seasonal.peak)
}

// The approved figures of earlier phases for P6.3, worked out from the answers
// in force alone.
function approvedFiguresInForce(
  inForce: readonly InForce[],
  track: ServiceTrack
): ApprovedFigures {
  if (track === "AC-PR-B") {
    const p31 = inForce
      .find(({ phase }) => phase.workbook === "03C")
      ?.answers.get(DESIGN_BASIS)

    return { "CAL-01": basisValue(p31, "PDB-01") }
  }

  const capacity = inForce.find(({ phase }) => phase.workbook === "03B")?.answers
  const p21 = capacity?.get(CAPACITY_BASIS)
  const p22 = capacity?.get(TIME_STUDY)

  const timed =
    p21 && p22
      ? timedLine({ [CAPACITY_BASIS]: p21, [TIME_STUDY]: p22 })
      : undefined

  const p13 = inForce
    .find(({ phase }) => phase.workbook === "03A")
    ?.answers.get(PROCESS_SEQUENCE)

  const steps = stepsOf(p13)

  return {
    "CAL-01": timed?.figures.outputNow,
    "CAL-02": timed?.figures.longestCycle?.value,
    "CAL-04": steps.length > 0 ? figuresOf(steps).leadTime : undefined,
  }
}

async function approvalDetailsOf(
  database: Reader,
  projectId: string,
  workbook: Workbook
) {
  const approvals = await approvalsInForce(database, [projectId])

  const [storedPhase] = await database
    .select({ approvedAt: projectPhases.approvedAt })
    .from(projectPhases)
    .where(
      and(
        eq(projectPhases.projectId, projectId),
        eq(projectPhases.workbook, workbook)
      )
    )
    .limit(1)

  const approval = approvals.find((row) => row.workbook === workbook)
  const approvedAt = approval?.at ?? storedPhase?.approvedAt ?? null
  const isThesisOnly = approval?.isThesisOnly ?? false

  return {
    approvedOn: approvedAt ? dayOf(approvedAt) : null,
    approvedBy: approval?.by ?? null,
    isThesisOnly,
    state: isThesisOnly
      ? ("approved_thesis_only" as const)
      : ("approved" as const),
  }
}

// One approved phase before the last, with only its approved screens, for an
// active client of the project. All read at one moment.
export async function readClientPhase({
  ctx: { database, actor },
  input: { projectId, workbook },
}: {
  ctx: ActionContext
  input: { projectId: string; workbook: string }
}): Promise<ShownClientPhase> {
  return database.transaction(
    async (transaction) => {
      const { project } = await openAsClient({
        ctx: { database: transaction, actor },
        input: { projectId },
      })

      const phase = routes[project.serviceTrack].phases
        .slice(0, -1)
        .find((each) => each.workbook === workbook)

      if (!phase) {
        throw projectNotFound()
      }

      const inForce = await answersInForce(transaction, project)

      const details = await approvalDetailsOf(
        transaction,
        project.id,
        phase.workbook
      )

      const current = inForce.find(
        ({ phase: each }) => each.workbook === phase.workbook
      )

      if (!current || current.isSkipped || current.version === undefined) {
        throw projectNotFound()
      }

      const screens = screensOf({
        track: project.serviceTrack,
        workbook: phase.workbook,
      }).filter(({ toolId }) => current.answers.has(toolId))

      return {
        project: { id: project.id, title: project.name },
        phase: {
          workbook: phase.workbook,
          name: phaseTitle(phase),
          state: details.state,
          version: current.version,
          approvedOn: details.approvedOn,
          approvedBy: details.approvedBy,
        },
        screens,
      }
    },
    { isolationLevel: "repeatable read", accessMode: "read only" }
  )
}

// Reads one approved screen for an active client inside the caller's
// transaction. Used by the page and the screen PDF so both follow the same rules.
export async function approvedScreenForClient(
  transaction: Reader,
  {
    actor,
    projectId,
    toolId,
  }: { actor: string; projectId: string; toolId: string }
) {
  const { project, details } = await openAsClient({
    ctx: { database: transaction, actor },
    input: { projectId },
  })

  const defined = getTool(toolId)

  const phase = routes[project.serviceTrack].phases
    .slice(0, -1)
    .find((each) => each.workbook === defined?.workbook)

  if (!defined || !servesTrack(defined, project.serviceTrack) || !phase) {
    throw projectNotFound()
  }

  const inForce = await answersInForce(transaction, project)

  const approval = await approvalDetailsOf(
    transaction,
    project.id,
    phase.workbook
  )

  const current = inForce.find(
    ({ phase: each }) => each.workbook === phase.workbook
  )

  if (
    !current ||
    current.isSkipped ||
    current.version === undefined ||
    !current.limits
  ) {
    throw projectNotFound()
  }

  const rawPayload = current.answers.get(defined.id)

  if (!rawPayload) {
    throw projectNotFound()
  }

  const cleanSaved = withoutLinkedValues(
    defined,
    withoutInternalValues(defined.id, rawPayload)
  )

  const words = wordsOf(inForce)
  const limits = await current.limits()

  const around: Around = {
    ...aroundThen(defined.id, limits, words),
    ...(winnerLineOf(defined.id) && { winner: await winnerIn(inForce) }),
    ...(peakLineOf(defined.id) && { peak: await peakIn(inForce) }),
    ...(showsApprovedFigures(defined.id) && {
      approved: approvedFiguresInForce(inForce, project.serviceTrack),
    }),
    // Its phase was approved only with an approved test plan (CHK-02).
    ...(hasTestPlan(phase.workbook) && { testPlan: "approved" as const }),
  }

  const cleanTool = toolAsShown(withoutLinkedFields(defined), { client: true })

  const listed = withLimitedRows(
    await withOtherScreens(transaction, project.id, cleanTool, words),
    around.limits
  )

  const shown = await shownOf(transaction, project, phase, {
    tool: listed,
    values: cleanSaved,
    around,
  })

  return {
    project,
    details,
    phase,
    shown,
    cleanSaved,
    version: current.version,
    ...approval,
  }
}

// One approved screen for an active client of the project, all read at one
// moment. Only the approved version in force is returned, never a draft.
export async function readClientScreen({
  ctx: { database, actor },
  input: { projectId, toolId },
}: {
  ctx: ActionContext
  input: { projectId: string; toolId: string }
}): Promise<ShownClientScreen> {
  return database.transaction(
    async (transaction) => {
      const found = await approvedScreenForClient(transaction, {
        actor,
        projectId,
        toolId,
      })

      return {
        project: {
          id: found.project.id,
          title: found.project.name,
          code: found.project.requestId,
          route: routeName(found.details),
        },
        phase: {
          workbook: found.phase.workbook,
          name: phaseTitle(found.phase),
          state: found.state,
          version: found.version,
          approvedOn: found.approvedOn,
          isThesisOnly: found.isThesisOnly,
        },
        tool: found.shown.tool,
        values: found.shown.values,
        around: found.shown.around,
      }
    },
    { isolationLevel: "repeatable read", accessMode: "read only" }
  )
}

// Sends a file stored in the approved answers in force of one screen to an
// active client. A file only in a draft or an older version is refused with
// "Page not found".
export async function clientScreenFile({
  ctx: { database, actor },
  input: { projectId, toolId, request },
  storage = getApp().storages(),
}: {
  ctx: ActionContext
  input: { projectId: string; toolId: string; request: Request }
  storage?: Storages
}): Promise<NextResponse> {
  const allowed = await database.transaction(
    async (transaction) => {
      const { project } = await openAsClient({
        ctx: { database: transaction, actor },
        input: { projectId },
      })

      const defined = getTool(toolId)

      const phase = routes[project.serviceTrack].phases
        .slice(0, -1)
        .find((each) => each.workbook === defined?.workbook)

      if (!defined || !servesTrack(defined, project.serviceTrack) || !phase) {
        throw projectNotFound()
      }

      const inForce = await answersInForce(transaction, project)

      const current = inForce.find(
        ({ phase: each }) => each.workbook === phase.workbook
      )

      if (!current || current.isSkipped || current.version === undefined) {
        throw projectNotFound()
      }

      const rawPayload = current.answers.get(defined.id)

      if (!rawPayload) {
        throw projectNotFound()
      }

      return {
        projectId: project.id,
        toolId: defined.id,
        payload: withoutLinkedValues(
          defined,
          withoutInternalValues(defined.id, rawPayload)
        ),
      }
    },
    { isolationLevel: "repeatable read", accessMode: "read only" }
  )

  try {
    return await unsafeSendStoredFile({
      database,
      request,
      projectId: allowed.projectId,
      toolId: allowed.toolId,
      payloads: [allowed.payload],
      storage,
    })
  } catch (error) {
    if (error instanceof FileNotFoundError) {
      throw projectNotFound()
    }

    throw error
  }
}
