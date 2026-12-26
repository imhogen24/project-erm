// What a person says about themselves when they set up their account. The form
// and the database read the same lists, so this file has no database code.

// Only what the person says. It gives no right to approve anything.
export const personas = ["student", "lecturer"] as const

export type Persona = (typeof personas)[number]

export const personaNames = {
  student: "Student / Design Team Member",
  lecturer: "Lecturer / Faculty Supervisor",
} as const satisfies Record<Persona, string>

export const departments = [
  "Mechanical",
  "Agricultural",
  "Chemical",
  "Industrial",
  "Manufacturing",
  "Other",
] as const

export type Department = (typeof departments)[number]
