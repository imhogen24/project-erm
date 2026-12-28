import type { Transaction } from "@imhogen/engine/audit"
import type { ActionContext } from "@imhogen/engine/context"
import type { JsonObject } from "@imhogen/engine/db/schema"
import {
  getDocumentControl,
  type DocumentControl,
} from "@imhogen/engine/document-control"
import { getRecord } from "@imhogen/engine/records/get-record"
import { copyShownTo } from "@imhogen/engine/records/record"
import { withSignerNames } from "@imhogen/engine/records/screen"
import type { ToolDefinition } from "@imhogen/engine/tools/define-tool"
import { getTool } from "@imhogen/engine/tools/registry"

import type { CheckResult, FailedTest } from "@/db/project-lists"
import type { ServiceTrack } from "@/db/schema"
import { withLimitedRows } from "@/lib/limited-rows"
import { peakLineOf, winnerLineOf, type Around } from "@/lib/live-values"
import { isEarlier, versionNumber } from "@/lib/phase-versions"
import { phaseOfRoute, type Phase } from "@/lib/project-routes"
import { testPlanFor } from "@/server/test-plan/plan-state"
import { projectNotFound } from "@/server/projects/project-errors"
import { openProject } from "@/server/projects/with-project"

import { aroundThen } from "./around-screen"
import { givenLists } from "./given-lists"
import {
  keptRecordsOf,
  keptTestsOf,
  keptVersionsOf,
  type KeptVersion,
} from "./kept-versions"
import { rowsOf, signaturesOf } from "./phase-signatures"
import { screensOf } from "./phase-work"
import { screenWithLists } from "./pick-lists"
import { changeInWork } from "./read-changes"
import { phasesOf } from "./read-phases"
import { studentRow, supervisorRow, type SignOffRow } from "./sign-off-rows"

type OfVersion = {
  projectId: string
  // As the address has it.
  version: string
}

export type VersionView = {
  phase: Phase
  number: number
  approvedAt: Date
  screens: { toolId: string; name: string }[]
  checks: CheckResult[]
  // The tests that still failed, when it was approved for the thesis only with them.
  failedTests: FailedTest[]
  signOffs: SignOffRow[]
}

export type KeptScreen = {
  phase: Phase
  number: number
  approvedAt: Date
  // Whether its approval was a thesis-only pass.
  isThesisOnly: boolean
  recordId: string
  // With the lists of the other screens as they were in that version.
  tool: ToolDefinition
  shown: JsonObject
  // The limits and the other screens of that version, for its sums.
  around: Around
  control: DocumentControl
}

// A version the phase's page lists as an earlier one. Any other number is refused
// as if it was not there, also that of the version in force, which the phase's own
// page shows.
async function earlierVersion(
  transaction: Transaction,
  {
    projectId,
    track,
    workbook,
    version,
  }: OfVersion & { track: ServiceTrack; workbook: string }
): Promise<{ phase: Phase; version: KeptVersion }> {
  const phase = phaseOfRoute(track, workbook)
  const number = versionNumber(version)

  const stored = (await phasesOf(transaction, projectId)).find(
    (each) => each.workbook === phase?.workbook
  )

  if (!phase || !stored || number === undefined) {
    throw projectNotFound()
  }

  const at = { projectId, workbook: phase.workbook }
  const change = await changeInWork(transaction, at)

  const kept = (await keptVersionsOf(transaction, at)).find(
    (each) => each.number === number
  )

  if (
    !kept ||
    !isEarlier(number, {
      version: stored.version,
      isChanging: change !== undefined,
    })
  ) {
    throw projectNotFound()
  }

  return { phase, version: kept }
}

// An earlier version of a phase, for anyone on the project: its screens, what its
// checks found and who signed.
export async function readVersion({
  ctx: { database, actor },
  input: { projectId, workbook, version: asked },
}: {
  ctx: ActionContext
  input: OfVersion & { workbook: string }
}): Promise<VersionView> {
  return database.transaction(
    async (transaction) => {
      const { project } = await openProject({
        ctx: { database: transaction, actor },
        input: { projectId },
      })

      const { phase, version } = await earlierVersion(transaction, {
        projectId,
        track: project.serviceTrack,
        workbook,
        version: asked,
      })

      const at = { projectId, workbook: phase.workbook }
      const { submission } = version

      const kept = (await keptRecordsOf(transaction, version.id)).map(
        ({ toolId }) => toolId
      )

      const rows = rowsOf(phase.workbook, {
        holders: [],
        signatures: await signaturesOf(transaction, at, submission.id),
        counts: () => true,
      })

      return {
        phase,
        number: version.number,
        approvedAt: version.approvedAt,
        screens: screensOf({
          track: project.serviceTrack,
          workbook: phase.workbook,
        }).filter(({ toolId }) => kept.includes(toolId)),
        checks: submission.checkResults,
        failedTests: keptTestsOf(submission),
        signOffs: [
          ...rows.map((row) => studentRow(row, phase.workbook, [], false)),
          supervisorRow(
            undefined,
            "approved",
            { ...submission, decidedBy: version.approvedBy },
            undefined
          ),
        ],
      }
    },
    { isolationLevel: "repeatable read", accessMode: "read only" }
  )
}

// The winning concept and the peak case are those of today, which may have changed
// since.
const withoutLinesOfToday = (tool: ToolDefinition): ToolDefinition => ({
  ...tool,
  fields: tool.fields.filter(
    ({ key }) => key !== winnerLineOf(tool.id) && key !== peakLineOf(tool.id)
  ),
})

// One screen as it was in an earlier version of its phase, for anyone on the
// project, with the document control of then.
export async function readKeptScreen({
  ctx,
  input: { projectId, toolId, version: asked },
}: {
  ctx: ActionContext
  input: OfVersion & { toolId: string }
}): Promise<KeptScreen> {
  const { database, actor } = ctx

  const { phase, version, copies, copy } = await database.transaction(
    async (transaction) => {
      const { project } = await openProject({
        ctx: { database: transaction, actor },
        input: { projectId },
      })

      const found = await earlierVersion(transaction, {
        projectId,
        track: project.serviceTrack,
        workbook: getTool(toolId)?.workbook ?? "",
        version: asked,
      })

      const copies = await keptRecordsOf(transaction, found.version.id)
      const copy = copies.find((each) => each.toolId === toolId)

      if (!copy) {
        throw projectNotFound()
      }

      return { ...found, copies, copy }
    },
    { isolationLevel: "repeatable read", accessMode: "read only" }
  )

  // The engine checks that the person may read the record. A kept copy never
  // changes, so it needs no part of the transaction.
  const { recordId } = copy
  const record = await getRecord({ ctx, input: { recordId } })
  const payload = await copyShownTo(database, actor, record, copy.payload)

  const answers = new Map(copies.map((each) => [each.toolId, each.payload]))

  const around: Around = {
    ...aroundThen(toolId, version.submission.limitValues, answers),
    ...(await testPlanFor(
      database,
      { projectId, workbook: phase.workbook },
      Object.fromEntries(answers),
      version.approvedAt
    )),
    ...(await givenLists(database, {
      projectId,
      toolIds: [toolId],
      keepsRows: true,
    })),
  }

  return {
    phase,
    number: version.number,
    approvedAt: version.approvedAt,
    isThesisOnly: version.submission.isThesisOnly,
    recordId,
    tool: withLimitedRows(
      await screenWithLists(
        database,
        projectId,
        // A copy is only ever of a registered screen of the phase.
        withoutLinesOfToday(getTool(toolId)!),
        answers
      ),
      around.limits
    ),
    around,
    shown: await withSignerNames(database, toolId, payload),
    control: await getDocumentControl(database, actor, recordId, copy),
  }
}
