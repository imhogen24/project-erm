import { escapeHtml, type RenderedEmail } from "./html"

export type PackageTransmittalData = {
  subject: string
  // The script the PM prepared, sent exactly as written. Blank lines
  // separate paragraphs.
  body: string
  // Every file sent with it, as base64.
  attachments: { filename: string; content: string; contentType: string }[]
}

// D6.1: the Technical Data Package to the client, with each of its files
// attached. The wording is the record's own, so nothing here adds to it.
export function packageTransmittal(
  data: PackageTransmittalData
): RenderedEmail {
  const paragraphs = data.body
    .split(/\n\s*\n/)
    .map((paragraph) => paragraph.trim())
    .filter((paragraph) => paragraph !== "")
    .map(
      (paragraph) => `<p>${escapeHtml(paragraph).replaceAll("\n", "<br>")}</p>`
    )
    .join("")

  return {
    subject: data.subject,
    text: data.body,
    html: `<!doctype html><html><body>${paragraphs}</body></html>`,
    attachments: data.attachments.map((file) => ({
      ...file,
      encoding: "base64" as const,
    })),
  }
}
