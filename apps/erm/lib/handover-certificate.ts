// D11.4, Final Handover Certificate (Transfer of Liability): the Logistics
// Officer prepares it, the client signs it, and the Head of Engineering
// countersigns for IMHOGEN, which hands the machine over and starts its
// warranty.
export const HANDOVER_CERTIFICATE = "D11.4"

// The sheet's line above 2.0's terms, kept as written.
export const handoverIntro = "By signing this document"

// The sheet's five terms of 2.0, which the Logistics Officer may reword
// before submitting.
export const handoverTerms = [
  "1. The physical equipment has been delivered, inspected, and found free of transit damage (Ref D11.2).",
  "2. The equipment has been installed, commissioned, and operates according to the agreed Design Specifications (Pr-Set).",
  "3. Client operators have received adequate safety and operational training (Ref D11.3).",
  "4. Ownership, operational liability, and risk of loss are hereby officially transferred from IMHOGEN LTD to the Client.",
  "5. The standard warranty period commences as of the date of this signature.",
]

// The declaration's five term fields, in order.
export const handoverTermKeys = [
  "term1",
  "term2",
  "term3",
  "term4",
  "term5",
] as const
