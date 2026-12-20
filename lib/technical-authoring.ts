import type { Role } from "@/db/schema"

// D10.2, Technical Authoring Tracker: the Lead Engineer tracks each section
// of the user manual and the maintenance guide to Approved. The Head of
// Engineering signs, which approves and locks it.
export const TECHNICAL_AUTHORING = "D10.2"

export const PENDING = "Pending"

export const DRAFTED = "Drafted"

export const APPROVED = "Approved"

export const sectionStatuses = [PENDING, DRAFTED, APPROVED]

// The sheet's starting sections, 2.1 to 2.4 and 3.1 to 3.3. The Lead
// Engineer may reword them.
export const userManualSections = [
  "General System Overview & Specs",
  "Safety Protocols & Ergonomic Limits",
  "Standard Operating Procedures (Startup/Shutdown)",
  "Troubleshooting Guide (Common Faults)",
]

export const maintenanceSections = [
  "Preventative Maintenance Schedule (Daily/Weekly/Monthly)",
  "Lubrication Points & Consumable Specs",
  "Recommended Spare Parts List (With internal Part Numbers)",
]

// Anyone on the staff may write a section or supply its content.
export const staffRoles: Role[] = [
  "OM",
  "PM",
  "HE",
  "LE",
  "AE",
  "LD",
  "FO",
  "CA",
  "PO",
  "IO",
  "WS",
  "T",
  "QA",
  "LFE",
  "LO",
  "CR",
  "MKT",
]

export { NO, YES, yesNo } from "@/lib/routing-traveler"
