// D6.10, Delivery & Acceptance Form, the "CAD lock": once a round's D6.9
// locks, the Head of Engineering sends the client the revised package with
// a formal declaration of acceptance. The client accepts and signs, and the
// HE countersigns, or the client asks for further revisions, which starts
// the next review round at D6.1.
export const ACCEPTANCE_FORM = "D6.10"

export const ACCEPT = "Accept and sign"

export const REQUEST_REVISIONS = "Request further revisions"

export const decisions = [ACCEPT, REQUEST_REVISIONS]

export const YES = "Yes"

export const NO = "No"

export const yesNo = [YES, NO]

// The sheet's line above 2.0's terms, kept as written.
export const declarationIntro =
  "By signing this document, the Client formally acknowledges and agrees to the following terms:"

// The sheet's four terms of 2.0, with [Insert Version] filled in with the
// round's D6.8 version, such as v2.0.
export function declarationTerms(version: string): string[] {
  return [
    `1. The engineering design, as represented in Technical Data Package (TDP) Version ${version}, meets all functional and technical requirements outlined in the original Project Brief.`,
    "2. All requested revisions and feedback have been satisfactorily incorporated by IMHOGEN LTD.",
    '3. This constitutes a "CAD Lock." The design is now legally frozen. Any subsequent requests to alter the design, dimensions, or materials will require a formal Change Order, subject to additional engineering fees and timeline extensions.',
    "4. IMHOGEN LTD is officially authorized to proceed to the Procurement and Fabrication Phase based exactly on these approved drawings.",
  ]
}

// The declaration's four term fields, in order.
export const termKeys = ["term1", "term2", "term3", "term4"] as const
