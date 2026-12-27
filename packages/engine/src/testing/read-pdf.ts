import { Font } from "@react-pdf/renderer"
import { getDocument, OPS } from "pdfjs-dist/legacy/build/pdf.mjs"

import type { PdfFont } from "../pdf/paper"

// A piece of text on a page: where it starts, from the page's left and foot, and how
// wide it is, in points.
export type PieceOfText = {
  text: string
  left: number
  foot: number
  width: number
  isTurned: boolean
}

export type PageOfPdf = {
  width: number
  height: number
  pieces: PieceOfText[]
  // All of it that stands straight, each space or line break as one space, so without
  // a watermark across the page.
  text: string
  pictures: number
}

const PICTURES = new Set([
  OPS.paintImageXObject,
  OPS.paintInlineImageXObject,
  OPS.paintImageXObjectRepeat,
])

// What a PDF says, page by page, for a test: read back from the file itself, as
// someone who copies its text gets it.
export async function readPdf(content: Buffer): Promise<PageOfPdf[]> {
  const pdf = await getDocument({
    data: new Uint8Array(content),
    useSystemFonts: false,
    verbosity: 0,
  }).promise

  const pages: PageOfPdf[] = []

  for (let number = 1; number <= pdf.numPages; number += 1) {
    const page = await pdf.getPage(number)

    const { width, height } = page.getViewport({ scale: 1 })

    const { items } = await page.getTextContent({
      // Else a µ is read as the Greek letter μ.
      disableNormalization: true,
    })

    const { fnArray } = await page.getOperatorList()

    const pieces = items.flatMap((item): PieceOfText[] => {
      if (!("str" in item) || item.str.trim() === "") {
        return []
      }

      const [, turn = 0, , , left = 0, foot = 0] = item.transform.map(Number)

      return [
        {
          text: item.str,
          left,
          foot,
          width: item.width,
          isTurned: Math.abs(turn) > 0.01,
        },
      ]
    })

    pages.push({
      width,
      height,
      pieces,
      text: pieces
        .filter(({ isTurned }) => !isTurned)
        .map(({ text }) => text)
        .join(" ")
        .replaceAll(/\s+/g, " "),
      pictures: fnArray.filter((operation) => PICTURES.has(operation)).length,
    })
  }

  await pdf.loadingTask.destroy()

  return pages
}

// The signs of a text that a font has no drawing of. The text of a PDF names a sign
// also when the font only draws an empty box for it. The font is one that a PDF was
// made with before.
export function missingFrom({ family }: PdfFont, text: string): string[] {
  const font = Font.getFont({ fontFamily: family }).data

  return [...text].filter(
    (sign) => !font?.hasGlyphForCodePoint(sign.codePointAt(0)!)
  )
}
