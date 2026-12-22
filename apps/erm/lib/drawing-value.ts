import { z } from "zod"

import type { JsonValue } from "@/db/schema"
import { fileIdOf } from "@/lib/file-reference"

// A `drawing` field's value: the canvas as an Excalidraw scene file, to open
// again and change, and a PNG of it, for the page, its View and the PDF. Both
// are files uploaded in the ERM (`file:<id>`). An empty canvas holds nothing.
export type DrawingValue = { scene: string; image: string }

const uploaded = z
  .string()
  .refine((reference) => fileIdOf(reference) !== undefined)

export const drawingValue = z.strictObject({
  scene: uploaded,
  image: uploaded,
})

// The drawing a value holds, or nothing.
export function drawingOfValue(
  value: JsonValue | undefined
): DrawingValue | undefined {
  return drawingValue.safeParse(value).data
}

// The drawing a form's text holds, such as a table's drawing cell while the
// form is open, or nothing while it is empty.
export function drawingOfText(
  text: string | undefined
): DrawingValue | undefined {
  if (!text) {
    return undefined
  }

  try {
    return drawingOfValue(JSON.parse(text))
  } catch {
    return undefined
  }
}

// Each uploaded image may be at most 10 MB, before the canvas shrinks it.
export const MAX_DRAWING_IMAGE_BYTES = 10 * 1024 * 1024

export const drawingImageTooBig =
  "This image is over 10 MB. Use a smaller photo or scan."

export const emptyDrawing = "Draw or add an image on the canvas"

// Whether a scene holds anything: any element not deleted.
export function sceneHasContent(
  elements: readonly { isDeleted?: boolean }[]
): boolean {
  return elements.some((element) => !element.isDeleted)
}
