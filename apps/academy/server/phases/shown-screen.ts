import type { ActionContext } from "@imhogen/engine/context"
import type { JsonObject } from "@imhogen/engine/db/schema"
import type { DocumentControl } from "@imhogen/engine/document-control"
import { withoutEmptyTables } from "@imhogen/engine/fields/left-out-tables"
import { uploadNames } from "@imhogen/engine/files/files"
import { uploadIdsOf } from "@imhogen/engine/pdf/record-document"
import type { Reader } from "@imhogen/engine/permissions"
import {
  getRecordScreen,
  type RecordScreen,
} from "@imhogen/engine/records/screen"
import type { ToolDefinition } from "@imhogen/engine/tools/define-tool"
import { getTool } from "@imhogen/engine/tools/registry"

import { withCopiedLists } from "@/lib/copied-lists"
import { withFollowedRows } from "@/lib/followed-rows"
import { withLimitedRows } from "@/lib/limited-rows"
import type { Around } from "@/lib/live-values"
import {
  withoutUnneededCells,
  withStartsOfRows,
  withUnneededRows,
} from "@/lib/needed-rows"
import { phaseOfRoute, type Phase } from "@/lib/project-routes"
import { limitsOfPhase } from "@/server/limits/limits-of-phase"
import { projectNotFound } from "@/server/projects/project-errors"
import { openProject, type Project } from "@/server/projects/with-project"
import { isLeftOutChapter } from "@/server/thesis/left-out"
import { offeredIn } from "@/server/thesis/offered-work"

import { aroundScreen } from "./around-screen"
import { phaseStatesOf, type PhaseStateRow } from "./phase-states"
import { screenWithLists } from "./pick-lists"
import { readKeptScreen } from "./read-version"
import { unneededRowsOn } from "./unneeded-rows"
import { workedValues } from "./worked-values"

// One screen as a reader sees it, now, in an earlier version of its phase, or
// in the client portal. The page, the PDF and every other way out read it here,
// so they say the same.
export type Shown = {
  project: Project
  phase: Phase
  // Its definition, with the rows its pick lists offer: the words behind each picked
  // ID are among them. A fixed row the project does not need is marked in it.
  tool: ToolDefinition
  // The saved answers and what comes from other screens, each signature with a name. A
  // table that follows another screen has its rows, also before anything is saved.
  values: JsonObject
  // The same with the starting rows, the worked-out cells and the totals, for whoever
  // does not work them out as they are typed.
  worked: JsonObject
  // The limits and the other screens its sums read, for whoever works them out.
  around: Around
  // Only what the app works out: each total by its key, and for a table its rows with
  // their worked-out cells among the others.
  live: JsonObject
  // The names of the uploaded files, by their IDs.
  files: ReadonlyMap<string, string>
}

export type ScreenNow = Shown & {
  version?: undefined
  recordId?: string
  // Its document control is empty while nobody started it.
  control: DocumentControl | null
  standing: PhaseStateRow
  // What the person may do with it.
  screen: RecordScreen
}

export type ScreenThen = Shown & {
  version: { number: number; approvedAt: Date; isThesisOnly: boolean }
  recordId: string
  control: DocumentControl
}

export type ShownScreen = ScreenNow | ScreenThen

// Turns a screen's definition, answers and surrounding data into what the page
// and the PDF show. It checks nobody's rights: the caller has already checked.
export async function shownOf(
  database: Reader,
  project: Project,
  phase: Phase,
  {
    tool: listed,
    values: saved,
    around,
  }: Pick<Shown, "tool" | "values" | "around">
): Promise<Shown> {
  const copied = withUnneededRows(
    withCopiedLists(listed, getTool(listed.id)!, saved),
    await unneededRowsOn(database, { projectId: project.id, toolId: listed.id })
  )

  const values = withStartsOfRows(
    copied,
    withoutUnneededCells(
      copied,
      withFollowedRows(
        copied,
        saved,
        around.records,
        around.approvedWork?.records,
        around.given
      )
    )
  )

  const tool = withoutEmptyTables(copied, values)

  const { worked, live } = workedValues(tool, values, around)

  return {
    project,
    phase,
    tool,
    values,
    worked,
    around,
    live,
    files: await uploadNames(database, project.id, uploadIdsOf(tool, worked)),
  }
}

// Anyone with a role on the project may read it, also once the project is closed. It
// is refused as if it did not exist for anyone else, for a screen the route does not
// have, for a chapter the thesis leaves out, and for a version that is not under Earlier versions. Undefined while its
// phase has not opened, also when an earlier route left a draft there.
export async function readShownScreen({
  ctx: { database, actor },
  input: { projectId, toolId, version },
}: {
  ctx: ActionContext
  // `version` as the address has it. Left out, it is the screen as it is now.
  input: { projectId: string; toolId: string; version?: string }
}): Promise<ShownScreen | undefined> {
  // All of it at one moment, so a phase approved meanwhile is never half of each.
  return database.transaction(
    async (transaction) => {
      const ctx = { database: transaction, actor }
      const { project } = await openProject({ ctx, input: { projectId } })
      const defined = getTool(toolId)
      const phase = phaseOfRoute(project.serviceTrack, defined?.workbook ?? "")

      if (!defined || !phase) {
        throw projectNotFound()
      }

      if (version !== undefined) {
        const kept = await readKeptScreen({
          ctx,
          input: { projectId, toolId, version },
        })

        return {
          ...(await shownOf(transaction, project, phase, {
            tool: kept.tool,
            values: kept.shown,
            around: { ...kept.around, offered: offeredIn(kept.tool) },
          })),
          version: {
            number: kept.number,
            approvedAt: kept.approvedAt,
            isThesisOnly: kept.isThesisOnly,
          },
          recordId: kept.recordId,
          control: kept.control,
        }
      }

      if (await isLeftOutChapter(transaction, { projectId, toolId })) {
        throw projectNotFound()
      }

      const standing = (await phaseStatesOf(transaction, [projectId])).find(
        ({ workbook }) => workbook === phase.workbook
      )

      if (!standing) {
        return undefined
      }

      const screen = await getRecordScreen(
        transaction,
        actor,
        projectId,
        toolId
      )

      const listed = await screenWithLists(transaction, projectId, defined)

      const around = await aroundScreen(transaction, {
        projectId,
        toolId,
        limits: await limitsOfPhase(transaction, standing),
      })

      const tool = withLimitedRows(listed, around.limits)
      const values = screen.record?.shown ?? {}

      return {
        ...(await shownOf(transaction, project, phase, {
          tool,
          values,
          around: { ...around, offered: offeredIn(tool) },
        })),
        recordId: screen.record?.id,
        control: screen.control,
        standing,
        screen,
      }
    },
    { isolationLevel: "repeatable read", accessMode: "read only" }
  )
}
