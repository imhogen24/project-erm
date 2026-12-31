import { MAX_FILES } from "@imhogen/engine/fields/file-reference"
import { z } from "zod"

import { isScreenshotType, SCREENSHOT_BYTES } from "@/lib/app-feedback"

const MB = 1_048_576

type Limit = {
  takes: (type: string) => boolean
  // At most each, in bytes.
  size: number
  // At once.
  count: number
}

const isImage = (type: string) => type.startsWith("image/")

const isVideo = (type: string) => type.startsWith("video/")

const only = (one: string) => (type: string) => type === one

// What each kind of upload takes (`uploadThrough` in packages/ui/src/lib/upload.ts names
// them): files of a file cell, the large pictures of a `large` one, and a drawing with
// its picture. The same as the ERM's (packages/engine/src/files/record-routes.ts).
const limits = {
  recordFiles: [
    { takes: isImage, size: 16 * MB, count: MAX_FILES },
    { takes: only("application/pdf"), size: 16 * MB, count: MAX_FILES },
    { takes: isVideo, size: 64 * MB, count: MAX_FILES },
  ],
  largeFiles: [{ takes: isImage, size: 128 * MB, count: MAX_FILES }],
  drawingFiles: [
    { takes: only("application/json"), size: 64 * MB, count: 1 },
    { takes: only("image/png"), size: 16 * MB, count: 1 },
  ],
  // Academy's own, of no screen. No SVG, which can hold a script.
  feedbackScreenshot: [
    { takes: isScreenshotType, size: SCREENSHOT_BYTES, count: 1 },
  ],
} satisfies Record<string, Limit[]>

// The kinds that belong to a screen of a project.
export const screenKindSchema = z.enum([
  "recordFiles",
  "largeFiles",
  "drawingFiles",
])

export type UploadKind = keyof typeof limits

// The type of a file a browser gave none.
const typeByEnding: ReadonlyMap<string, string> = new Map([
  ["pdf", "application/pdf"],
  ["jpg", "image/jpeg"],
  ["jpeg", "image/jpeg"],
  ["png", "image/png"],
  ["webp", "image/webp"],
  ["tif", "image/tiff"],
  ["tiff", "image/tiff"],
  ["psd", "image/vnd.adobe.photoshop"],
  ["mp4", "video/mp4"],
  ["mov", "video/quicktime"],
])

const endingOf = (name: string) =>
  /\.([^.]+)$/.exec(name)?.[1]?.toLowerCase() ?? ""

export type AskedFile = { name: string; type: string; size: number }

// The files with their types, or why they are refused: one that is wrong refuses all.
export function checkFiles(
  kind: UploadKind,
  asked: readonly AskedFile[]
): { files: AskedFile[] } | { refused: string } {
  const files = asked.map((file) => ({
    ...file,
    type: file.type || (typeByEnding.get(endingOf(file.name)) ?? ""),
  }))

  const limitOf = ({ type }: AskedFile): Limit | undefined =>
    limits[kind].find(({ takes }) => takes(type))

  if (files.length > MAX_FILES) {
    return { refused: `Upload at most ${MAX_FILES} files at once.` }
  }

  for (const file of files) {
    const limit = limitOf(file)

    if (!limit) {
      return { refused: "This type of file is not accepted here." }
    }

    if (file.size > limit.size) {
      return { refused: "This file is too large." }
    }

    if (files.filter((each) => limitOf(each) === limit).length > limit.count) {
      return { refused: "Too many files at once." }
    }
  }

  return { files }
}
