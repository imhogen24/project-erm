import { fileIdOf } from "@imhogen/engine/fields/file-reference"
import type { Section } from "@imhogen/engine/pdf/record-document"
import type { Reader } from "@imhogen/engine/permissions"
import { and, eq, inArray } from "drizzle-orm"

import { files, toolRecords } from "@/db/schema"
import {
  approvedWorkOf,
  type ApprovedPart,
  type ProjectOnRoute,
} from "@/server/thesis/approved-work"
import { thesisChaptersOf } from "@/server/thesis/read-thesis"

export type OfferedPicture = {
  fileId: string
  // "P1.1 Design Brief: System boundary & context diagram".
  name: string
  // The record it is on, through which the team sees it (/api/files).
  recordId: string
}

type Found = { fileId: string; name: string; toolId: string }

// The canvases a section draws, by the PNG each is stored with. Not a signature, and not
// a picture somebody uploaded to a table's cell, which may be a JPG.
function canvasesIn(section: Section): { fileId: string; label: string }[] {
  const found = (fileId: string | undefined, label: string) =>
    fileId ? [{ fileId, label }] : []

  switch (section.kind) {
    case "drawing": {
      return section.signature ? [] : found(section.image, section.title)
    }

    case "cardTable": {
      return section.rows.flatMap(({ heading, cards }) =>
        cards.flatMap(({ image, label }) =>
          found(
            image,
            [...heading.map(({ text }) => text), label]
              .filter((text) => text !== "")
              .join(" ")
          )
        )
      )
    }

    case "conceptGrid": {
      return section.rows.flatMap(({ name, cells }) =>
        cells.flatMap(({ image }, index) =>
          found(image, `${name}, ${section.concepts[index] ?? index + 1}`)
        )
      )
    }

    default: {
      return []
    }
  }
}

function picturesOf({ name, toolId, sections }: ApprovedPart): Found[] {
  const canvases = sections.flatMap(canvasesIn)

  return canvases.map(({ fileId, label }) => ({
    fileId,
    toolId,
    // A part with one canvas has its name.
    name: canvases.length === 1 ? name : `${name}, ${label}`,
  }))
}

// The pictures a team may put on its portfolio page: the canvases of the approved work,
// then the covers and the section pictures of the thesis chapters that are not left out.
// Each file once, and only a PNG of this very project, so neither a drawing's scene nor
// another project's file is ever among them. It checks nobody's rights: the caller does.
export async function offeredPictures(
  database: Reader,
  project: ProjectOnRoute
): Promise<OfferedPicture[]> {
  const work = await approvedWorkOf(database, project)
  const { chapters } = await thesisChaptersOf(database, project)

  const found: Found[] = [
    ...work.flatMap(({ parts }) => parts.flatMap(picturesOf)),
    ...chapters
      .filter(({ leftOut }) => leftOut === undefined)
      .flatMap(
        ({ id, name, toolId, cover, besideCover, secondPicture, sections }) =>
          [
            { picture: cover, of: "Cover" },
            { picture: besideCover, of: secondPicture?.caption ?? "" },
            ...sections.map(({ picture, heading }, index) => ({
              picture,
              of: heading || `Section ${index + 1}`,
            })),
          ].flatMap(({ picture, of }) => {
            const fileId = picture && fileIdOf(picture.image)

            return fileId
              ? [{ fileId, toolId, name: `${id} ${name}: ${of}` }]
              : []
          })
      ),
  ]

  if (found.length === 0) {
    return []
  }

  const pngs = await database
    .select({ id: files.id })
    .from(files)
    .where(
      and(
        eq(files.projectId, project.id),
        eq(files.contentType, "image/png"),
        inArray(files.id, [...new Set(found.map(({ fileId }) => fileId))])
      )
    )

  const records = await database
    .select({ id: toolRecords.id, toolId: toolRecords.toolId })
    .from(toolRecords)
    .where(eq(toolRecords.projectId, project.id))

  return found.flatMap(({ fileId, name, toolId }, index) => {
    const record = records.find((each) => each.toolId === toolId)
    const isFirst = found.findIndex((each) => each.fileId === fileId) === index

    return isFirst && record && pngs.some(({ id }) => id === fileId)
      ? [{ fileId, name, recordId: record.id }]
      : []
  })
}
