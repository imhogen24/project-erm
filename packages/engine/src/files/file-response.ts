// A file made for one person, and how the browser is sent it.
export type MadeFile = { fileName: string; content: Buffer }

// Characters a file name may not hold on Windows or macOS.
function safeName(name: string) {
  return name.replaceAll(/[\\/:*?"<>|]+/g, "-").trim()
}

// "D1.3 Received Request Record - Meat Slicer.pdf": a document's title, its
// project, and what else tells it apart, such as "version 1".
export const fileNameOf = (ending: string, ...parts: string[]) =>
  `${safeName(parts.join(" - "))}.${ending}`

// The whole name for filename*, which may not hold ' ( ) or * as they are,
// though encodeURIComponent leaves them.
function extended(name: string) {
  return encodeURIComponent(name).replaceAll(
    /['()*]/g,
    (character) => `%${character.charCodeAt(0).toString(16).toUpperCase()}`
  )
}

// The Content-Disposition of a file: downloaded, or shown in the page, under its name.
// The plain name keeps to ASCII for old browsers; filename* holds it whole.
export function dispositionOf(
  disposition: "attachment" | "inline",
  fileName: string
) {
  const ascii = fileName
    .replaceAll(/[^\x20-\x7e]/g, "_")
    .replaceAll(/["\\]/g, "'")

  return `${disposition}; filename="${ascii}"; filename*=UTF-8''${extended(fileName)}`
}

// A file sent to the browser: downloaded, or shown in the page, such as in a
// preview panel. Never cached, since it is one person's view.
export function fileResponse(
  file: MadeFile,
  {
    contentType,
    disposition,
    headers,
  }: {
    contentType: string
    disposition: "attachment" | "inline"
    headers?: Record<string, string>
  }
) {
  return new Response(new Uint8Array(file.content), {
    headers: {
      "Content-Type": contentType,
      "Content-Disposition": dispositionOf(disposition, file.fileName),
      "Cache-Control": "private, no-store",
      ...headers,
    },
  })
}
