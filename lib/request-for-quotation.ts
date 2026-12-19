// D7.3, Request for Quotation: one per vendor for a D7.2 buying category,
// raised, filled in and signed by the PO, who sends its PDF to the vendor.
export const REQUEST_FOR_QUOTATION = "D7.3"

// Where the sheet sends the goods unless the PO types another place.
export const DELIVERY_LOCATION = "IMHOGEN HQ, Kumasi"

// The sheet's 4.0, IMHOGEN's standard terms, each a row the PO may edit
// before signing.
export const standardTerms = [
  "All quoted prices must be inclusive of delivery to the stated location unless specified otherwise.",
  "Please indicate clearly if VAT/Taxes are included or excluded from the quoted prices.",
  "Goods failing incoming QA inspection (D7.6) will be rejected and returned at the vendor's expense.",
  "Quotes must be valid for a minimum of 14 days.",
]
