import { layout, type RenderedEmail } from "./html"

// As the bell says it too.
export const QUOTE_PUBLISHED_TITLE = "Your words are on the Academy website"

export type QuotePublishedData = {
  name: string
  // Exactly as the public reads it.
  quote: string
  // The role and institution beside it.
  beside: string
  link: string
}

// Sent to whoever wrote feedback when IMHOGEN's staff publish words of it.
export function quotePublished(data: QuotePublishedData): RenderedEmail {
  const lines = [
    `Hello ${data.name},`,
    `${QUOTE_PUBLISHED_TITLE}:`,
    `“${data.quote}”`,
    `Beside them stands: ${data.beside}. Your name is not shown.`,
    "You can take your permission back at any time on the page Feedback, and the quote is gone at once.",
  ]

  return {
    subject: QUOTE_PUBLISHED_TITLE,
    text: [...lines, `Open Feedback: ${data.link}`].join("\n\n"),
    html: layout(lines, data.link, "Open Feedback"),
  }
}
