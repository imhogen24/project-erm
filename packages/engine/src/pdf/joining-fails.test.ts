import { expect, it, vi } from "vitest"

import { readPdf } from "../testing/read-pdf"
import { samplePdf } from "../testing/sample-files"

import { renderDocument, type FileAfter } from "./document-pdf"

it("still gives the document when its files cannot be joined, and names them", async () => {
  vi.spyOn(console, "error").mockReturnValue()

  const join = vi.fn(() => Promise.reject(new Error("Stopped")))
  const bytes = await samplePdf([{ text: "Stands" }])

  const files = ["a.pdf", "b.pdf"].map((name): FileAfter => ({
    name,
    read: () => Promise.resolve(bytes),
    missing: "This file could not be attached.",
  }))

  const pages = await readPdf(
    await renderDocument(
      {
        title: "Peeler",
        subject: "Thesis",
        parts: [{ heading: "Work", blocks: [{ kind: "text", text: "Hi" }] }],
        foot: "Peeler",
      },
      {},
      files,
      join
    )
  )

  expect(join).toHaveBeenCalledOnce()
  expect(pages).toHaveLength(3)
  expect(pages[0]!.text).toContain("Page 1 of 3")

  for (const [index, name] of ["a.pdf", "b.pdf"].entries()) {
    expect(pages[index + 1]!.text).toContain(name)
    expect(pages[index + 1]!.text).toContain("This file could not be attached.")
    expect(pages[index + 1]!.text).toContain(`Page ${index + 2} of 3`)
  }
})
