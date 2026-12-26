// The lists behind who confirms a supervisor. Screens and the database read the
// same lists, so this file has no database code.

export const supervisorGroupKinds = ["department", "association"] as const

export type SupervisorGroupKind = (typeof supervisorGroupKinds)[number]

// The first is for a department, the other two for an association.
export const contactPositions = [
  "department_contact",
  "association_admin",
  "faculty_patron",
] as const

export type ContactPosition = (typeof contactPositions)[number]

export const teamKinds = [
  "university_course",
  "student_association",
  "independent",
] as const

export type TeamKind = (typeof teamKinds)[number]

export const requestDeciders = ["contact", "imhogen"] as const

// Why a request is with IMHOGEN and not with a contact.
export const imhogenReasons = [
  "independent_team",
  "no_contact",
  "contact_on_team",
  "no_answer",
] as const

export type ImhogenReason = (typeof imhogenReasons)[number]

export const supervisorRequestStatuses = [
  "waiting",
  "confirmed",
  "refused",
  "withdrawn",
] as const

export const supervisorActions = [
  "group_added",
  "group_changed",
  "contact_added",
  "contact_changed",
  "contact_removed",
  "list_person_added",
  "list_person_changed",
  "list_person_removed",
  "request_asked",
  "request_reminded",
  "request_moved",
  "request_confirmed",
  "request_refused",
  "request_withdrawn",
  // An account that said Student was changed to Lecturer.
  "account_made_lecturer",
] as const
