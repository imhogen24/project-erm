import { z } from "zod"

import { emailPickKinds, type EmailPickKind } from "@/db/project-email-lists"

// Pure rules for the PDFs attached to an official email: limits, file names, total size
// and messages. Both the draft UI and the server read them here.

export const MOST_EMAIL_PDFS = 10

// 15 MB = 15 * 1024 * 1024 = 15,728,640 bytes.
export const MOST_EMAIL_PDF_BYTES = 15 * 1024 * 1024

export const attachmentMessages = {
  tooMany: `Attach at most ${MOST_EMAIL_PDFS} PDFs.`,
  tooLarge: "The PDFs are larger than 15 MB together. Remove some.",
  pickGone: (name: string) => `"${name}" is no longer in the project. Remove it.`,
  couldNotAttach: (name: string) =>
    `"${name}" could not be attached. Try again, or remove it.`,
  tooManyAtOnce: "Many PDFs are being made. Try again in a minute.",
  cannotAttach: "This PDF cannot be attached.",
} as const

export type EmailPick = {
  kind: EmailPickKind
  targetId: string
}

export const emailPickSchema = z.strictObject({
  kind: z.enum(emailPickKinds),
  targetId: z.string().min(1).max(200),
})

export const emailPicksSchema = z.array(emailPickSchema)

export const pickKey = ({ kind, targetId }: EmailPick) => `${kind}:${targetId}`

// Each PDF keeps the name its own download has. If two are the same, ignoring capital
// letters, the later ones get a number: shaft.pdf, shaft (2).pdf, Shaft (3).pdf.
export function uniquePdfNames(names: readonly string[]): string[] {
  const seen = new Set<string>()

  return names.map((name) => {
    const lower = name.toLowerCase()

    if (!seen.has(lower)) {
      seen.add(lower)

      return name
    }

    const dot = name.lastIndexOf(".")
    const hasExtension = dot > 0
    const base = hasExtension ? name.slice(0, dot) : name
    const extension = hasExtension ? name.slice(dot) : ""

    let number = 2
    let candidate = `${base} (${number})${extension}`

    while (seen.has(candidate.toLowerCase())) {
      number += 1
      candidate = `${base} (${number})${extension}`
    }

    seen.add(candidate.toLowerCase())

    return candidate
  })
}

export const totalPdfBytes = (sizes: readonly number[]): number =>
  sizes.reduce((sum, size) => sum + size, 0)

export const fitsTotalPdfSize = (sizes: readonly number[]): boolean =>
  totalPdfBytes(sizes) <= MOST_EMAIL_PDF_BYTES

export const pdfCountText = (count: number): string =>
  count === 1 ? "1 PDF" : `${count} PDFs`
