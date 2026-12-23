import type { FormValues } from "@imhogen/engine/fields/values"

// P1.1, the design brief, the first tool of Workbook 5, on Tier 1 only,
// opened once D4.8 locks: the Lead Engineer sets out the problem, the
// objectives, the stakeholders, the system's boundary, its constraints and
// assumptions, and how success is measured. The LE, the PM and the Head of
// Engineering then sign in turn, and the HE's signature approves and locks
// it. Every later WB05 tool refers back to it.

export const DESIGN_BRIEF = "P1.1"

// The stakeholders the analysis starts on. The LE can rename them, and add
// and remove rows.
export const startingStakeholders = [
  "User",
  "Client",
  "Manufacturer",
  "Maintenance",
  "Designer",
  "Regulator",
]

// Where P1.1 starts before the LE saves anything: the stakeholder
// analysis on its six rows.
export function designBriefStart(): FormValues {
  return {
    stakeholders: startingStakeholders.map((stakeholder) => ({ stakeholder })),
  }
}
