import type { Transaction } from "@imhogen/engine/audit"
import type { ActionContext } from "@imhogen/engine/context"
import type { JsonObject } from "@imhogen/engine/db/schema"
import type { DocumentControl } from "@imhogen/engine/document-control"
import { computedCells } from "@imhogen/engine/fields/computed-columns"
import { startingFixedRows } from "@imhogen/engine/fields/fixed-rows"
import { withOwnRows } from "@imhogen/engine/fields/own-rows"
import { shownFromValues } from "@imhogen/engine/fields/shown-from"
import { withLive } from "@imhogen/engine/fields/with-live"
import { uploadNames } from "@imhogen/engine/files/files"
import { uploadIdsOf } from "@imhogen/engine/pdf/record-document"
import {
  getRecordScreen,
  type RecordScreen,
} from "@imhogen/engine/records/screen"
import type { ToolDefinition } from "@imhogen/engine/tools/define-tool"
import { getTool } from "@imhogen/engine/tools/registry"
import { z } from "zod"

import { withFollowedRows } from "@/lib/followed-rows"
import { withLimitedRows } from "@/lib/limited-rows"
import { liveValues, type Around } from "@/lib/live-values"
import { phaseOfRoute, type Phase } from "@/lib/project-routes"
import { limitsOfPhase } from "@/server/limits/limits-of-phase"
import { projectNotFound } from "@/server/projects/project-errors"
import { openProject, type Project } from "@/server/projects/with-project"
import { isLeftOutChapter } from "@/server/thesis/left-out"

import { aroundScreen } from "./around-screen"
import { phaseStatesOf, type PhaseStateRow } from "./phase-states"
import { screenWithLists } from "./pick-lists"
import { readKeptScreen } from "./read-version"

// One screen as a person on the project sees it, now or in an earlier version of its
// phase. The page, the PDF and every other way out read it here, so they say the
// same.
type Shown = {
  project: Project
  phase: Phase
  // Its definition, with the rows its pick lists offer: the words behind each picked
  // ID are among them.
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

const rows = z.array(z.record(z.string(), z.json())).catch([])

const isEmpty = (value: JsonObject[string] | undefined) =>
  value === undefined || value === null || value === ""

// The rows of each table that always has them, as the screen opens them: every fixed
// row, with the option a cell nobody answered starts on.
function withFixedRows(tool: ToolDefinition, values: JsonObject): JsonObject {
  const tables = tool.fields.flatMap((field): [string, JsonObject[]][] => {
    if (field.type !== "table" || !field.fixedRows) {
      return []
    }

    const saved = rows.parse(values[field.key])
    const starts = startingFixedRows(field)

    const opened = starts.map((start, index): JsonObject => ({
      ...start,
      ...Object.fromEntries(
        Object.entries(saved[index] ?? {}).filter(
          ([, value]) => !isEmpty(value)
        )
      ),
      ...field.fixedRows![index],
    }))

    return [[field.key, [...opened, ...saved.slice(starts.length)]]]
  })

  return { ...values, ...Object.fromEntries(tables) }
}

async function shownOf(
  database: Transaction,
  project: Project,
  phase: Phase,
  { tool, values: saved, around }: Pick<Shown, "tool" | "values" | "around">
): Promise<Shown> {
  const values = withFollowedRows(tool, saved, around.records)
  const opened = withFixedRows(tool, values)

  const parts = [
    liveValues(tool.id, opened, around),
    computedCells(tool.fields, opened),
    shownFromValues(tool, opened),
  ]

  // One after the other, as they may fill in cells of the same table, such as Verb +
  // Noun and Status of the evoked functions.
  const worked = parts.reduce<JsonObject>(withLive, opened)

  // Read from the merged rows, so a table that two of them fill in keeps both.
  const workedKeys = new Set(parts.flatMap((part) => Object.keys(part ?? {})))

  const live = Object.fromEntries(
    Object.entries(worked).filter(([key]) => workedKeys.has(key))
  )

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

// The screen with the rows of its own tables among the options of those that list
// them, as the form adds them while they are typed.
export const withOwnOptions = ({
  tool,
  worked,
}: Pick<Shown, "tool" | "worked">): ToolDefinition => ({
  ...tool,
  fields: tool.fields.map((field) => withOwnRows(field, worked)),
})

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
            around: kept.around,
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
          around,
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
