import type { EmailAttachment } from "@imhogen/engine/email"

import { escapeHtml, type RenderedEmail } from "./html"

// An official email of a project: the message as it was typed, then the two lines the app
// closes every one with. It has no link, as it is for people outside the app.
export function projectEmail({
  subject,
  message,
  senderLine,
  replyLine,
  replyTo,
  attachments,
}: {
  subject: string
  message: string
  senderLine: string
  replyLine: string
  replyTo: string
  attachments?: EmailAttachment[]
}): RenderedEmail {
  const lined = (text: string) => escapeHtml(text).replaceAll("\n", "<br>")

  return {
    subject,
    replyTo,
    text: `${message}\n\n${senderLine}\n${replyLine}`,
    html: `<!doctype html><html><body><p>${lined(message)}</p><p>${lined(`${senderLine}\n${replyLine}`)}</p></body></html>`,
    ...(attachments && attachments.length > 0 && { attachments }),
  }
}
