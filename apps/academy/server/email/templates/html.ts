import type { ComposedEmail } from "@imhogen/engine/email"

// What a template writes. The sender is added as the email goes out.
export type RenderedEmail = Omit<ComposedEmail, "from">

export function escapeHtml(value: string) {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;")
}

// Every template shares this shell, so each writes only its own lines.
export function layout(lines: string[], link: string, linkText: string) {
  const paragraphs = lines.map((line) => `<p>${escapeHtml(line)}</p>`).join("")

  return `<!doctype html><html><body>${paragraphs}<p><a href="${escapeHtml(link)}">${escapeHtml(linkText)}</a></p></body></html>`
}
