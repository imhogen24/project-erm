// One quote as the public reads it (server/quotes/read-quotes.ts).
export type PublicQuote = {
  // The writer's words, with "…" where some were left out.
  quote: string
  role: string
  institution?: string
  part?: string
  // The portfolio page of the project, while its team shares it.
  portfolioHref?: string
}

// How large a quote is set: the shorter it is, the larger, from three words to the 600
// characters a quote may have. The sizes themselves are in app/quotes.css.
const steps = [
  { most: 24, size: "poster" },
  { most: 90, size: "large" },
  { most: 200, size: "medium" },
  { most: 380, size: "small" },
] as const

export type QuoteSize = (typeof steps)[number]["size"] | "text"

export const quoteSize = (quote: string): QuoteSize =>
  steps.find(({ most }) => quote.length <= most)?.size ?? "text"
