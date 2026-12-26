import { z } from "zod"

import { departments, personas, type Persona } from "@/db/person-lists"
import { phoneNumber } from "@/lib/phone-number"

export {
  departments,
  personaNames,
  personas,
  type Persona,
} from "@/db/person-lists"

export const UNIVERSITY_LENGTH = 120

const WORKSPACE_NAME_LENGTH = 80

const messages = {
  persona: "Choose who you are.",
  phone: "Enter the number with its country code, such as +233 24 123 4567.",
  university: "Choose your university, or type its name.",
  department: "Choose your department.",
  workspaceName: "Name your workspace.",
}

export const requiredText = (message: string, max: number) =>
  z
    .string(message)
    .trim()
    .min(1, message)
    .max(max, `Use at most ${max} characters.`)

// A phone number as it is typed. It comes out in its stored form.
export const phoneField = z
  .string(messages.phone)
  .transform((typed, context) => {
    const phone = phoneNumber(typed)

    if (!phone) {
      context.addIssue({ code: "custom", message: messages.phone })

      return z.NEVER
    }

    return phone
  })

// What a person says about themselves.
export const personDetails = z.object({
  persona: z.enum(personas, messages.persona),
  phone: phoneField,
  university: requiredText(messages.university, UNIVERSITY_LENGTH),
  department: z
    .string(messages.department)
    .pipe(z.enum(departments, messages.department)),
})

export type PersonDetails = z.input<typeof personDetails>

// What to call the workspace.
export const workspaceDetails = z.object({
  workspaceName: requiredText(messages.workspaceName, WORKSPACE_NAME_LENGTH),
})

export type WorkspaceDetails = z.input<typeof workspaceDetails>

// The whole form. It checks it in the browser, and the server checks it again.
export const accountDetails = personDetails.extend(workspaceDetails.shape)

export type AccountDetails = z.input<typeof accountDetails>

export const STUDENT_CONTACT_MESSAGE =
  "A student cannot be a department contact."

// How someone who confirms supervisors sets up their account: whether they are
// a contact at all, and whether of a department.
export type ContactSetUp = { isContact: boolean; isDepartmentContact: boolean }

// The form as this person fills it in. A contact is asked for no workspace, so
// a name sent for one is not looked at, and a department's contact is never a
// student.
export function accountDetailsFor({
  isContact,
  isDepartmentContact,
}: ContactSetUp) {
  return accountDetails.extend({
    persona: personDetails.shape.persona.refine(
      (persona) => !isDepartmentContact || persona !== "student",
      STUDENT_CONTACT_MESSAGE
    ),
    workspaceName: isContact ? z.string() : accountDetails.shape.workspaceName,
  })
}

// The `as` of an address, such as /sign-up?as=lecturer. Anything that is not
// one of the two answers is ignored.
export function personaFrom(
  as: string | string[] | undefined
): Persona | undefined {
  return personas.find((persona) => persona === as)
}
