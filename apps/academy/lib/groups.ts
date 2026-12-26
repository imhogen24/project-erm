import type { Department } from "@/db/person-lists"
import type {
  ContactPosition,
  SupervisorGroupKind,
} from "@/db/supervisor-lists"
import { shortUniversity } from "@/lib/universities"

// A university department or a student association, whose contacts confirm
// supervisors. This file has no database code, so screens can read it.

export type { SupervisorGroupKind }

export const GROUPS_PATH = "/groups"

// The waiting list, for contacts and IMHOGEN's staff.
export const SUPERVISORS_PATH = "/supervisors"

export function groupPath(groupId: string): string {
  return `${GROUPS_PATH}/${groupId}`
}

// The buttons of a group's contacts, so the keyboard goes on to the next one
// when a contact is removed.
export const ADD_CONTACT_ID = "add-contact"

export const removeContactId = (contactId: string) => `remove-${contactId}`

type Named = {
  kind: SupervisorGroupKind
  university: string | null
  department: Department | null
  name: string | null
}

// "Mechanical", or the association's name.
export function groupName({ department, name }: Named): string {
  return department ?? name ?? ""
}

// The same with its university, where nothing else says which one.
export function groupFullName(group: Named): string {
  return group.university
    ? `${groupName(group)} at ${group.university}`
    : groupName(group)
}

// The same in few words, for a table: "Mechanical, KNUST".
export function groupShortName(group: Named): string {
  return group.university
    ? `${groupName(group)}, ${shortUniversity(group.university)}`
    : groupName(group)
}

export const positionNames = {
  department_contact: "Department contact",
  association_admin: "Association admin",
  faculty_patron: "Faculty patron",
} as const satisfies Record<ContactPosition, string>

export const positionsOf = {
  department: ["department_contact"],
  association: ["association_admin", "faculty_patron"],
} as const satisfies Record<SupervisorGroupKind, readonly ContactPosition[]>
