import { fileNameOf, fileResponse, type MadeFile } from "../files/file-response"

export type RecordPdf = MadeFile

export const pdfFileName = (...parts: string[]) => fileNameOf("pdf", ...parts)

// A PDF sent to the browser: downloaded as a file, or shown in the page, such
// as in a preview panel.
export const pdfResponse = (
  pdf: RecordPdf,
  disposition: "attachment" | "inline"
) => fileResponse(pdf, { contentType: "application/pdf", disposition })
