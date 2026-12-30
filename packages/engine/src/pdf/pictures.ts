import { getApp } from "../app/app-definition"
import type { Database } from "../db"
import { uploadedFileContent } from "../files/files"
import type { Storages } from "../files/storage"

import { isJpg, isPng } from "./picture-check"
import type { Section } from "./record-document"

// A picture's bytes, or nothing when it cannot be read, so the PDF is made all the
// same.
type Read = (id: string) => Promise<Buffer | undefined>

// The sections with their pictures read in, so the PDF draws them. The caller has
// checked who may read the record.
export function readPictures(
  database: Pick<Database, "select">,
  projectId: string,
  sections: readonly Section[],
  storage: Storages = getApp().storages()
): Promise<Section[]> {
  const read: Read = async (id) => {
    try {
      const { bytes } = await uploadedFileContent(
        database,
        projectId,
        id,
        storage
      )

      return bytes
    } catch (error) {
      console.error("A picture could not be read for the PDF", error)

      return undefined
    }
  }

  return Promise.all(sections.map((section) => withPictures(section, read)))
}

const withPicture = async <Of extends { image?: string }>(
  of: Of,
  read: Read
) => (of.image ? { ...of, png: await read(of.image) } : of)

async function withPictures(section: Section, read: Read): Promise<Section> {
  switch (section.kind) {
    case "cardTable": {
      return {
        ...section,
        rows: await Promise.all(
          section.rows.map(async (row) => ({
            ...row,
            cards: await Promise.all(
              row.cards.map((card) => withPicture(card, read))
            ),
          }))
        ),
      }
    }

    case "conceptGrid": {
      return {
        ...section,
        rows: await Promise.all(
          section.rows.map(async (row) => ({
            ...row,
            cells: await Promise.all(
              row.cells.map((cell) => withPicture(cell, read))
            ),
          }))
        ),
      }
    }

    case "table": {
      if (!section.pictures) {
        return section
      }

      return {
        ...section,
        pictures: await Promise.all(
          section.pictures.map(async (picture) => {
            const bytes = await read(picture.image)

            // Only a real PNG or JPG is drawn; anything else stays its name.
            return bytes && (isJpg(bytes) || isPng(bytes))
              ? { ...picture, png: bytes, jpg: isJpg(bytes) }
              : picture
          })
        ),
      }
    }

    case "drawing": {
      return withPicture(section, read)
    }

    case "rows":
    case "text":
    case "list":
    case "diagram": {
      return section
    }
  }
}
