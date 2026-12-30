import { getApp } from "@imhogen/engine/app-definition"
import type { Storages } from "@imhogen/engine/files/storage"
import type { Look } from "@imhogen/engine/pdf/paper"
import { pdfFileName, type RecordPdf } from "@imhogen/engine/pdf/pdf-response"
import { readPictures } from "@imhogen/engine/pdf/pictures"
import { sectionsOf, widestTable } from "@imhogen/engine/pdf/record-document"
import {
  controlFacts,
  renderRecord,
  shownWhen,
  type Content,
  type Fact,
} from "@imhogen/engine/pdf/record-pdf"
import type { Reader } from "@imhogen/engine/permissions"

import { earlierVersionName, printedState } from "@/lib/phase-state"
import { phaseTitle } from "@/lib/project-routes"
import { isChapter } from "@/lib/thesis"
import {
  downloadName,
  screenOfRecord,
  type RecordAsked,
} from "@/server/phases/screen-of-record"
import type { Shown, ShownScreen } from "@/server/phases/shown-screen"
import { withOwnOptions } from "@/server/phases/worked-values"
import { hasThesisWatermark } from "@/server/workspaces/clean-copy"
import { hasWatermark, WATERMARK } from "@/server/workspaces/watermark"

import { fonts } from "./fonts"

type Asked = RecordAsked & {
  // When it is downloaded, which every page says.
  now?: Date
  storage?: Storages
}

// A table with this many columns is too wide for a page that stands.
export const WIDE = 8

function stateOf(shown: ShownScreen): string {
  if (shown.version) {
    return earlierVersionName(shown.version)
  }

  return printedState(shown.standing.state, shown.standing.version)
}

export type ScreenPdfParts = {
  shown: Pick<Shown, "project" | "phase" | "tool" | "worked" | "files">
  fileName: string
  title: string
  state: string
  facts: Fact[]
  isMarked: boolean
  now?: Date
  storage?: Storages
}

// Builds the PDF content and look of a screen without checking who may read it:
// the caller has already checked.
export async function unsafeScreenContent(
  database: Reader,
  {
    shown,
    fileName,
    title,
    state,
    facts,
    isMarked,
    now = new Date(),
    storage = getApp().storages(),
  }: ScreenPdfParts
): Promise<{ fileName: string; content: Content; look: Look }> {
  const { project, phase, worked, files } = shown
  const sections = sectionsOf(withOwnOptions(shown), worked, files)

  return {
    fileName,
    content: {
      title,
      subject: project.name,
      line: [project.name, project.requestId, phaseTitle(phase)].join(" · "),
      state,
      facts,
      foot: `${title} · Downloaded ${shownWhen(now)}`,
      sections: await readPictures(database, project.id, sections, storage),
    },
    look: {
      fonts,
      landscape: widestTable(sections) >= WIDE,
      unreadable: "This drawing could not be read.",
      ...(isMarked && { watermark: WATERMARK }),
    },
  }
}

// Renders one screen as a PDF without checking who may read it: the caller has
// already checked.
export async function unsafeScreenPdf(
  database: Reader,
  parts: ScreenPdfParts
): Promise<RecordPdf> {
  const { fileName, content, look } = await unsafeScreenContent(database, parts)

  return { fileName, content: await renderRecord(content, look) }
}

// What the PDF of a screen holds and how it looks: what someone who only reads sees
// on the sheet, and nothing about the work, such as comments.
export async function screenContent({
  ctx,
  input,
  now = new Date(),
  storage = getApp().storages(),
}: Asked): Promise<{ fileName: string; content: Content; look: Look }> {
  const shown = await screenOfRecord({ ctx, input })
  const { project, control } = shown

  const [title, ...rest] = downloadName(shown)

  // A chapter follows the whole thesis, or a team could put a clean one together.
  const isMarked = await (
    isChapter(shown.tool.id) ? hasThesisWatermark : hasWatermark
  )(ctx.database, project.id)

  return unsafeScreenContent(ctx.database, {
    shown,
    fileName: pdfFileName(title, ...rest),
    title,
    state: stateOf(shown),
    facts: controlFacts(control, "Project ID"),
    isMarked,
    now,
    storage,
  })
}

// One screen as a PDF, for this person. It changes nothing.
export async function screenPdf(asked: Asked): Promise<RecordPdf> {
  const { fileName, content, look } = await screenContent(asked)

  return { fileName, content: await renderRecord(content, look) }
}
