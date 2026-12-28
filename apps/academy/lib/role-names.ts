import type { Role } from "@/db/schema"

export type { Role }

// Every role in full, as people read it.
export const roleNames = {
  PL: "Project Lead",
  DE: "Design Lead",
  AN: "Analysis & Simulation Engineer",
  CA: "CAD & Drafting Specialist",
  TE: "Prototype & Test Engineer",
  SUP: "Supervisor",
  CoSupervisor: "Co-supervisor",
  Observer: "Observer",
  Mentor: "Association mentor",
  IMHOGEN: "IMHOGEN staff",
  Finance: "Finance staff",
} as const satisfies Record<Role, string>

// The roles the leader gives. Project Lead is not one: it goes to whoever made
// the project, or to whom the supervisor names.
export const teamRoles = ["DE", "AN", "CA", "TE"] as const satisfies Role[]

export type TeamRole = (typeof teamRoles)[number]

// The role beside a name: a code people know, such as DE, or the word for it.
// "CoSupervisor" is neither, so it is written as people read it.
export const shortRole = (role: Role): string =>
  role === "CoSupervisor" ? roleNames[role] : role

// "DE Design Lead".
export const roleTitle = (role: Role) => `${role} ${roleNames[role]}`

// The roles as the table lists them, in the order of the list.
export const isTeamRole = (role: Role): role is TeamRole =>
  teamRoles.some((each) => each === role)
