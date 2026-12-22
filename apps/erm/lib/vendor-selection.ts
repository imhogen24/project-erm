// D7.4, Vendor Selection Matrix: one per D7.2 buying category, the vendors'
// quotes from its locked D7.3 RFQs side by side, the PO's pick, signed by
// the HE.
export const VENDOR_SELECTION = "D7.4"

// A quote over this many cedis needs at least `MINIMUM_QUOTES` priced
// vendors before the comparison can be submitted.
export const THREE_QUOTES_ABOVE = 5000

export const MINIMUM_QUOTES = 3

// A vendor's priced quote: its name and total.
export type Quote = { vendor: string; total: number }

// How many more vendors a comparison needs priced before it can be
// submitted: none while every total is within GHS 5,000, otherwise up to
// three different vendors, so three RFQs to one vendor count once.
export function quotesShort(quotes: readonly Quote[]): number {
  const vendors = new Set(quotes.map((quote) => quote.vendor))

  return quotes.some((quote) => quote.total > THREE_QUOTES_ABOVE)
    ? Math.max(0, MINIMUM_QUOTES - vendors.size)
    : 0
}
