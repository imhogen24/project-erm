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

// The projects whose supervisor those people may replace.
export const TEAMS_PATH = "/supervisors/teams"

export function groupPath(groupId: string): string {
  return `${GROUPS_PATH}/${groupId}`
}

// The buttons of a group's two tables, so the keyboard goes on to the next one
// when a row is removed.
export const ADD_CONTACT_ID = "add-contact"

export const ADD_LIST_PERSON_ID = "add-list-person"

export const removeButtonId = (rowId: string) => `remove-${rowId}`

// Where the keyboard goes on once a row is removed: the next one's bin, or the
// one before for the last, or the table's Add button when none is left.
export function buttonAfter(
  rows: readonly { id: string }[],
  index: number,
  addButtonId: string
): string {
  const near = rows[index + 1] ?? rows[index - 1]

  return near ? removeButtonId(near.id) : addButtonId
}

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

// What a group calls the people on its list.
export const listNames = {
  department: {
    title: "Lecturers",
    one: "lecturer",
    many: "lecturers",
    personTitle: "Academic Title",
  },
  association: {
    title: "Approved outside experts",
    one: "expert",
    many: "experts",
    personTitle: "Job title and company",
  },
} as const satisfies Record<
  SupervisorGroupKind,
  { title: string; one: string; many: string; personTitle: string }
>

// Someone on a group's list, as its page shows them.
export type ListedPerson = {
  id: string
  name: string
  email: string
  phone: string | null
  title: string
  addedAt: Date
  addedBy: string
  // For a department: the email is not on one of its domains.
  isOtherEmail: boolean
}
