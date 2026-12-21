export const MDS_1_1 = "MDS.1.1"

export { NO, YES, yesNo } from "@/lib/routing-traveler"

export const inputOutputRows = [
  { category: "Materials" },
  { category: "Energy" },
  { category: "Information" },
] as const

export const processMilestones = [
  "Concept Synthesis",
  "Fabrication",
  "Testing",
] as const

export const channels = [
  {
    channel: "Website",
    message: "https://imhogen.com/services/product",
    objective: "Force fill 'Product Dev' Form",
  },
  {
    channel: "Social Media",
    message: "LinkedIn / Instagram / FB",
    objective: "Showcase 'Process' and 'Output'",
  },
  {
    channel: "Conferences",
    message: "Technical Poster / Video",
    objective: "Establish IMHOGEN as Ghana's R&D hub",
  },
] as const

export const contentCertification =
  "I certify that this content is technically accurate and client-confidentiality has been cleared."
