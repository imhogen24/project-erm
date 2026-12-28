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

export type RequestDecider = (typeof requestDeciders)[number]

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
  // Somebody was chosen in place of a project's supervisor.
  "supervisor_replaced",
  // A replacement that was asked for, and what became of it.
  "replacement_asked",
  "replacement_suggested",
  "replacement_withdrawn",
  "replacement_refused",
  "replacement_reason_changed",
  "replacement_ended",
  // What the hourly job does about one: reminds its contacts, sends it to IMHOGEN,
  // or puts it back to be chosen when the chosen person did not answer.
  "replacement_reminded",
  "replacement_moved",
  "replacement_unanswered",
  // An account that said Student was changed to Lecturer.
  "account_made_lecturer",
] as const

// Why a supervisor is replaced. The last one only the app gives, when the
// student rule refuses a supervisor who had accepted.
export const replacementReasons = [
  "has_left",
  "asked_to_stop",
  "no_answer",
  "cannot_supervise",
] as const

export type ReplacementReason = (typeof replacementReasons)[number]

// Open is choosing, when somebody must be chosen, or invited, when the chosen
// person has not answered. It is done once they accept, and ended when nobody is
// needed any more (replacementEndings).
export const replacementStatuses = [
  "choosing",
  "invited",
  "done",
  "ended",
] as const

// Who asked for a replacement. Nobody did when the contact or IMHOGEN replaced the
// supervisor themselves, or the student rule refused them.
export const replacementAskers = ["team", "supervisor"] as const

export type ReplacementAsker = (typeof replacementAskers)[number]

// Why a replacement ended with nobody new: the asker withdrew it, the contact or
// IMHOGEN refused it, the supervisor decided the phase that waited, their own
// request took its place, the project closed, or the project received its final
// approval.
export const replacementEndings = [
  "withdrawn",
  "refused",
  "supervisor_answered",
  "supervisor_asked",
  "project_closed",
  "project_finished",
] as const

export type ReplacementEnding = (typeof replacementEndings)[number]
