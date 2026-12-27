import type { ActionContext } from "@imhogen/engine/context"
import { isUuid } from "@imhogen/engine/fields/is-uuid"
import { storages, type Storages } from "@imhogen/engine/files/storage"
import type { Look } from "@imhogen/engine/pdf/paper"
import { pdfFileName, type RecordPdf } from "@imhogen/engine/pdf/pdf-response"
import { readPictures } from "@imhogen/engine/pdf/pictures"
import { sectionsOf, widestTable } from "@imhogen/engine/pdf/record-document"
import {
  controlFacts,
  renderRecord,
  shownWhen,
  type Content,
} from "@imhogen/engine/pdf/record-pdf"
import { eq } from "drizzle-orm"

import { toolRecords } from "@/db/schema"
import { earlierVersionName, printedState } from "@/lib/phase-state"
import { phaseTitle } from "@/lib/project-routes"
import { toolTitle } from "@/lib/tool-id"
import { isReachable } from "@/server/phases/read-phases"
import {
  readShownScreen,
  withOwnOptions,
  type ShownScreen,
} from "@/server/phases/shown-screen"
import { projectNotFound } from "@/server/projects/project-errors"
import { hasWatermark, WATERMARK } from "@/server/workspaces/watermark"

import { fonts } from "./fonts"

type Asked = {
  ctx: ActionContext
  // `version` as the address has it.
  input: { recordId: string; version?: string }
  // When it is downloaded, which every page says.
  now?: Date
  storage?: Storages
}

// A table with this many columns is too wide for a page that stands.
const WIDE = 8

function stateOf(shown: ShownScreen): string {
  if (shown.version) {
    return earlierVersionName(shown.version)
  }

  const { state, version } = shown.standing

  // An opened phase has another state, or it would not be shown.
  if (state === "not_open") {
    throw projectNotFound()
  }

  return printedState(state, version)
}

// The screen of a record, through the same gates as its page: a role on the project
// and a phase that has opened. Every refusal is the same "Page not found", also for a
// void record and for one that is not the screen's own.
async function screenOf({ ctx, input }: Pick<Asked, "ctx" | "input">) {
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

// What the PDF of a screen holds and how it looks: what someone who only reads sees
// on the sheet, and nothing about the work, such as comments.
export async function screenContent({
  ctx,
  input,
  now = new Date(),
  storage = storages,
}: Asked): Promise<{ fileName: string; content: Content; look: Look }> {
  const shown = await screenOf({ ctx, input })
  const { project, phase, tool, worked, files, control, version } = shown

  const title = toolTitle({ toolId: tool.id, name: tool.name })
  const sections = sectionsOf(withOwnOptions(shown), worked, files)
  const marked = await hasWatermark(ctx.database, project.id)

  return {
    fileName: pdfFileName(
      title,
      project.name,
      ...(version ? [`version ${version.number}`] : [])
    ),
    content: {
      title,
      subject: project.name,
      line: [project.name, project.requestId, phaseTitle(phase)].join(" · "),
      state: stateOf(shown),
      facts: controlFacts(control, "Project ID"),
      foot: `${title} · Downloaded ${shownWhen(now)}`,
      sections: await readPictures(ctx.database, project.id, sections, storage),
    },
    look: {
      fonts,
      landscape: widestTable(sections) >= WIDE,
      unreadable: "This drawing could not be read.",
      ...(marked && { watermark: WATERMARK }),
    },
  }
}

// One screen as a PDF, for this person. It changes nothing.
export async function screenPdf(asked: Asked): Promise<RecordPdf> {
  const { fileName, content, look } = await screenContent(asked)

  return { fileName, content: await renderRecord(content, look) }
}
