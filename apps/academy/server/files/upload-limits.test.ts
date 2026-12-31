import { describe, expect, it } from "vitest"

import { checkFiles, type UploadKind } from "./upload-limits"

const MB = 1_048_576

const isTaken = (
  kind: UploadKind,
  files: { type: string; size?: number; name?: string }[]
) =>
  "files" in
  checkFiles(
    kind,
    files.map((file) => ({ name: "a", size: 1, ...file }))
  )

const many = (count: number, type: string) =>
  Array.from({ length: count }, () => ({ type }))

describe("what may be uploaded", () => {
  it.each([
    ["recordFiles", "image/jpeg", 16],
    ["recordFiles", "application/pdf", 16],
    ["recordFiles", "video/mp4", 64],
    ["largeFiles", "image/tiff", 128],
    ["drawingFiles", "application/json", 64],
    ["drawingFiles", "image/png", 16],
    ["feedbackScreenshot", "image/png", 16],
    ["feedbackScreenshot", "image/jpeg", 16],
    ["feedbackScreenshot", "image/webp", 16],
  ] as const)("%s takes %s up to %i MB", (kind, type, most) => {
    expect(isTaken(kind, [{ type, size: most * MB }])).toBe(true)
    expect(isTaken(kind, [{ type, size: most * MB + 1 }])).toBe(false)
  })

  it("refuses the types of another kind, and all files when one is wrong", () => {
    for (const [kind, type] of [
      ["recordFiles", "application/json"],
      ["recordFiles", "text/html"],
      ["largeFiles", "application/pdf"],
      ["largeFiles", "video/mp4"],
      ["drawingFiles", "image/jpeg"],
      ["drawingFiles", "application/pdf"],
      ["feedbackScreenshot", "image/svg+xml"],
      ["feedbackScreenshot", "image/gif"],
      ["feedbackScreenshot", "application/pdf"],
    ] as const) {
      expect(isTaken(kind, [{ type }]), `${kind} ${type}`).toBe(false)
    }

    expect(
      isTaken("recordFiles", [{ type: "image/png" }, { type: "text/html" }])
    ).toBe(false)
  })

  it("takes ten files at once, and one drawing with its picture", () => {
    for (const [kind, type] of [
      ["recordFiles", "image/png"],
      ["recordFiles", "application/pdf"],
      ["recordFiles", "video/mp4"],
      ["largeFiles", "image/png"],
    ] as const) {
      expect(isTaken(kind, many(10, type))).toBe(true)
      expect(isTaken(kind, many(11, type))).toBe(false)
    }

    // Also when they are of two types.
    expect(
      isTaken("recordFiles", [
        ...many(6, "image/png"),
        ...many(5, "application/pdf"),
      ])
    ).toBe(false)

    const [scene, picture] = [
      { type: "application/json" },
      { type: "image/png" },
    ]

    expect(isTaken("drawingFiles", [scene, picture])).toBe(true)
    expect(isTaken("drawingFiles", [scene, scene])).toBe(false)
    expect(isTaken("drawingFiles", [scene, picture, picture])).toBe(false)
  })

  it("gives a file without a type the one its name ends in", () => {
    const typeOf = (name: string) => {
      const checked = checkFiles("recordFiles", [{ name, type: "", size: 1 }])

      return "files" in checked ? checked.files[0]!.type : undefined
    }

    expect(
      Object.fromEntries(
        "pdf jpg jpeg png webp tif tiff psd mp4 mov"
          .split(" ")
          .map((ending) => [ending, typeOf(`a.b.${ending.toUpperCase()}`)])
      )
    ).toEqual({
      pdf: "application/pdf",
      jpg: "image/jpeg",
      jpeg: "image/jpeg",
      png: "image/png",
      webp: "image/webp",
      tif: "image/tiff",
      tiff: "image/tiff",
      psd: "image/vnd.adobe.photoshop",
      mp4: "video/mp4",
      mov: "video/quicktime",
    })

    for (const name of ["a.exe", "a.svg", "pdf", "a.pdf.zip", "a."]) {
      expect(typeOf(name), name).toBeUndefined()
    }
  })
})
