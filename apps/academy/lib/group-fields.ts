import { personName } from "@imhogen/engine/fields/person-name"
import { tidy } from "@imhogen/ui/lib/search-options"
import { z } from "zod"

import { contactPositions } from "@/db/supervisor-lists"
import {
  departments,
  requiredText,
  UNIVERSITY_LENGTH,
} from "@/lib/account-details"
import { NAME_RULES } from "@/lib/auth-page"
import { emailField } from "@/lib/supervisor-fields"
import { isTeamName } from "@/lib/universities"

// What IMHOGEN's staff fill in about a department, an association and a
// contact. The dialogs check it in the browser, and the server checks it again.

const messages = {
  university: "Choose the university, or type its name.",
  department: "Choose the department.",
  domain: "Enter a domain, such as university.edu.",
  name: "Enter the association's name.",
  position: "Choose their position.",
  howChecked: "Say how you checked them.",
}

const ASSOCIATION_NAME_LENGTH = 120

const HOW_CHECKED_LENGTH = 300

// Two or more parts of letters, digits and hyphens with a dot between them, the
// last with no digits only, so an address such as 10.0.0.1 is not one.
const domainForm =
  /^(?=.{1,253}$)([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+(?!\d+$)[a-z0-9][a-z0-9-]{0,61}[a-z0-9]$/

// "@University.example, uni.example" comes out as ["university.example",
// "uni.example"], each once.
const emailDomains = z.string(messages.domain).transform((typed, context) => {
  const domains = typed
    .split(",")
    .map((part) => part.trim().toLowerCase().replace(/^@/, ""))
    .filter((part) => part !== "")

  if (
    domains.length === 0 ||
    !domains.every((domain) => domainForm.test(domain))
  ) {
    context.addIssue({ code: "custom", message: messages.domain })

    return z.NEVER
  }

  return [...new Set(domains)]
})

export const departmentFields = z.object({
  university: requiredText(messages.university, UNIVERSITY_LENGTH)
    .overwrite(tidy)
    .refine((name) => !isTeamName(name), messages.university),
  department: z
    .string(messages.department)
    .pipe(z.enum(departments, messages.department)),
  emailDomains,
})

export type DepartmentFields = z.input<typeof departmentFields>

export const associationFields = z.object({
  name: requiredText(messages.name, ASSOCIATION_NAME_LENGTH).overwrite(tidy),
})

export type AssociationFields = z.input<typeof associationFields>

export const groupFields = z.discriminatedUnion("kind", [
  departmentFields.extend({ kind: z.literal("department") }),
  associationFields.extend({ kind: z.literal("association") }),
])

export type GroupFields = z.input<typeof groupFields>

export const contactFields = z.object({
  name: personName({ ...NAME_RULES, tooShort: "Enter their full name." }),
  email: emailField,
  position: z
    .string(messages.position)
    .pipe(z.enum(contactPositions, messages.position)),
  howChecked: requiredText(messages.howChecked, HOW_CHECKED_LENGTH),
})

export type ContactFields = z.input<typeof contactFields>
