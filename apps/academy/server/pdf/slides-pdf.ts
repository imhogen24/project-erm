import { getApp } from "@imhogen/engine/app-definition"
import type { ActionContext } from "@imhogen/engine/context"
import type { Storages } from "@imhogen/engine/files/storage"
import type { Look } from "@imhogen/engine/pdf/paper"
import { pdfFileName, type RecordPdf } from "@imhogen/engine/pdf/pdf-response"
import { readPictures } from "@imhogen/engine/pdf/pictures"
import type { Section } from "@imhogen/engine/pdf/record-document"
import {
  renderSlides,
  type SlidePage,
  type SlidesContent,
} from "@imhogen/engine/pdf/slides-pdf"

import { MOST_POINTS } from "@/lib/slides"
import { SLIDES_NAME } from "@/lib/tool-id"
import { readSlides, type SlidesNow } from "@/server/thesis/slides/read-slides"
import { hasThesisWatermark } from "@/server/workspaces/clean-copy"
import { WATERMARK } from "@/server/workspaces/watermark"

import { fonts } from "./fonts"
import { isDrawn, pictureOf } from "./thesis-chapter-part"
import { titleSheetOf } from "./thesis-pdf"

type Asked = {
  ctx: ActionContext
  input: { projectId: string }
  // When it is downloaded, which the first page says while the work is not approved.
  now?: Date
  storage?: Storages
}

// "1 of 3 tables", for a part that has more than the one a slide shows.
function noteOf(sections: readonly Section[]): string | undefined {
  if (sections.length < 2) {
    return undefined
  }

  const kind = sections.every(isDrawn)
    ? "drawings"
    : sections.some(isDrawn)
      ? "parts"
      : "tables"

  return `1 of ${sections.length} ${kind}`
}

// The part wins from a picture. One that is no longer approved work shows nothing.
function shownOn({
  approved,
  picture,
}: SlidesNow["slides"][number]): Pick<SlidePage, "section" | "note"> {
  if (approved && !approved.isRemoved) {
    return { section: approved.sections[0], note: noteOf(approved.sections) }
  }

  return picture ? { section: pictureOf(picture) } : {}
}

// What the PDF of the slides holds and how it looks. What to say is not in it, and nothing
// that waits is.
export async function slidesContent({
  ctx,
  input,
  now = new Date(),
  storage = getApp().storages(),
}: Asked): Promise<{ fileName: string; content: SlidesContent; look: Look }> {
  const { database } = ctx

  const { opened, standing, approval, slides } = await readSlides({
    ctx,
    input,
  })

  const { project, details } = opened

  const { title, facts, state } = await titleSheetOf(
    database,
    { project, standing, approval, chapters: [] },
    details,
    now
  )

  const pages: SlidePage[] = []

  for (const slide of slides) {
    const { section, note } = shownOn(slide)

    const [read] = section
      ? await readPictures(database, project.id, [section], storage)
      : []

    pages.push({
      heading: slide.heading,
      points: slide.points.slice(0, MOST_POINTS),
      section: read,
      note,
      sources: slide.sources,
    })
  }

  return {
    fileName: pdfFileName(SLIDES_NAME, project.name),
    content: {
      title: project.name,
      subject: SLIDES_NAME,
      first: { title, facts, state },
      slides: pages,
      foot: project.name,
    },
    look: {
      fonts,
      missingSign: "□",
      unreadable: "This drawing could not be read.",
      ...((await hasThesisWatermark(database, project.id)) && {
        watermark: WATERMARK,
      }),
    },
  }
}

// The slides as a PDF for this person. It is made afresh each time and stored nowhere.
export async function slidesPdf(asked: Asked): Promise<RecordPdf> {
  const { fileName, content, look } = await slidesContent(asked)

  return { fileName, content: await renderSlides(content, look) }
}
