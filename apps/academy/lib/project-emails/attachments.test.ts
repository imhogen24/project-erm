import { describe, expect, it } from "vitest"

import {
  attachmentMessages,
  fitsTotalPdfSize,
  MOST_EMAIL_PDF_BYTES,
  MOST_EMAIL_PDFS,
  pdfCountText,
  totalPdfBytes,
  uniquePdfNames,
} from "./attachments"

describe("uniquePdfNames", () => {
  it("numbers repeated names ignoring capital letters", () => {
    expect(uniquePdfNames(["shaft.pdf", "shaft.pdf", "Shaft.pdf"])).toEqual([
      "shaft.pdf",
      "shaft (2).pdf",
      "Shaft (3).pdf",
    ])
  })

  it("keeps distinct names unchanged", () => {
    expect(uniquePdfNames(["shaft.pdf", "hopper.pdf"])).toEqual([
      "shaft.pdf",
      "hopper.pdf",
    ])
  })

  it("skips a numbered name that is already taken", () => {
    expect(
      uniquePdfNames(["shaft.pdf", "shaft (2).pdf", "shaft.pdf"])
    ).toEqual(["shaft.pdf", "shaft (2).pdf", "shaft (3).pdf"])
  })
})

describe("total PDF size", () => {
  it("passes at 15,728,640 bytes and refuses 15,728,641 bytes", () => {
    expect(MOST_EMAIL_PDF_BYTES).toBe(15_728_640)
    expect(fitsTotalPdfSize([15_728_640])).toBe(true)
    expect(fitsTotalPdfSize([15_728_641])).toBe(false)
    expect(fitsTotalPdfSize([10_000_000, 5_728_640])).toBe(true)
    expect(fitsTotalPdfSize([10_000_000, 5_728_641])).toBe(false)
    expect(totalPdfBytes([100, 200, 300])).toBe(600)
  })
})

describe("attachment messages and counts", () => {
  it("match every required message word for word", () => {
    expect(MOST_EMAIL_PDFS).toBe(10)
    expect(attachmentMessages.tooMany).toBe("Attach at most 10 PDFs.")
    expect(attachmentMessages.tooLarge).toBe(
      "The PDFs are larger than 15 MB together. Remove some."
    )
    expect(attachmentMessages.pickGone("shaft-drawing.pdf")).toBe(
      '"shaft-drawing.pdf" is no longer in the project. Remove it.'
    )
    expect(attachmentMessages.couldNotAttach("Thesis")).toBe(
      '"Thesis" could not be attached. Try again, or remove it.'
    )
    expect(attachmentMessages.tooManyAtOnce).toBe(
      "Many PDFs are being made. Try again in a minute."
    )
  })

  it("formats PDF counts in singular and plural", () => {
    expect(pdfCountText(1)).toBe("1 PDF")
    expect(pdfCountText(2)).toBe("2 PDFs")
  })
})
