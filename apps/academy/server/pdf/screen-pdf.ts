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

import { earlierVersionName, printedState } from "@/lib/phase-state"
import { phaseTitle } from "@/lib/project-routes"
import { isChapter } from "@/lib/thesis"
import {
  downloadName,
  screenOfRecord,
  type RecordAsked,
} from "@/server/phases/screen-of-record"
import type { ShownScreen } from "@/server/phases/shown-screen"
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

// What the PDF of a screen holds and how it looks: what someone who only reads sees
// on the sheet, and nothing about the work, such as comments.
export async function screenContent({
  ctx,
  input,
  now = new Date(),
  storage = storages,
}: Asked): Promise<{ fileName: string; content: Content; look: Look }> {
  const shown = await screenOfRecord({ ctx, input })
  const { project, phase, worked, files, control } = shown

  const [title, ...rest] = downloadName(shown)
  const sections = sectionsOf(withOwnOptions(shown), worked, files)

  // A chapter follows the whole thesis, or a team could put a clean one together.
  const marked = await (
    isChapter(shown.tool.id) ? hasThesisWatermark : hasWatermark
  )(ctx.database, project.id)

  return {
    fileName: pdfFileName(title, ...rest),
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
