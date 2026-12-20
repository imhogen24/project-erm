import { layout, placeholder, type RenderedEmail } from "./html"

export type RowAnnouncedData = {
  recordTitle: string
  message: string
  link: string
}

// Sent to the roles a tool names as a draft is saved with a row they must
// hear of, such as the PM and the QA when D11.2 records a damaged point.
export function rowAnnounced(data: RowAnnouncedData): RenderedEmail {
  const lines = [`${placeholder}: ${data.message}.`, `On: ${data.recordTitle}`]

  return {
    subject: `[${placeholder}] Reported: ${data.recordTitle}`,
    text: [...lines, `Open it: ${data.link}`].join("\n\n"),
    html: layout(lines, data.link),
  }
}
