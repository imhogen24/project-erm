import type { ActionContext } from "@imhogen/engine/context"
import { isUuid } from "@imhogen/engine/fields/is-uuid"
import { eq } from "drizzle-orm"

import { toolRecords } from "@/db/schema"
import { toolTitle } from "@/lib/tool-id"
import { projectNotFound } from "@/server/projects/project-errors"

import { isReachable } from "./read-phases"
import { readShownScreen, type ShownScreen } from "./shown-screen"

export type RecordAsked = {
  ctx: ActionContext
  // `version` as the address has it.
  input: { recordId: string; version?: string }
}

// The screen of a record, for every file made of one, through the same gates as its
// page: a role on the project and a phase that has opened. Every refusal is the same
// "Page not found", also for a void record and for one that is not the screen's own.
export async function screenOfRecord({ ctx, input }: RecordAsked) {
  const { recordId, version } = input

  if (!isUuid(recordId) || !(await isReachable(ctx.database, recordId))) {
    throw projectNotFound()
  }

  const [record] = await ctx.database
    .select({ projectId: toolRecords.projectId, toolId: toolRecords.toolId })
    .from(toolRecords)
    .where(eq(toolRecords.id, recordId))

  const shown =
    record && (await readShownScreen({ ctx, input: { ...record, version } }))

  if (!shown?.control || shown.recordId !== recordId) {
    throw projectNotFound()
  }

  return { ...shown, control: shown.control }
}

// What a downloaded file of the screen is named after: its title, the project and,
// for an earlier version, which.
export const downloadName = ({
  tool,
  project,
  version,
}: Pick<ShownScreen, "tool" | "project" | "version">): [
  title: string,
  ...rest: string[],
] => [
  toolTitle({ toolId: tool.id, name: tool.name }),
  project.name,
  ...(version ? [`version ${version.number}`] : []),
]
