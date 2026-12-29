import { personName } from "@imhogen/engine/fields/person-name"
import { z } from "zod"

import type { InvitationKind, InvitationStatus } from "@/db/project-lists"
import type { TeamKind } from "@/db/supervisor-lists"
import { NAME_RULES } from "@/lib/auth-page"
import { teamRoles } from "@/lib/role-names"
import {
  emailField,
  supervisorFields,
  supervisorTitle,
} from "@/lib/supervisor-fields"

export type { InvitationKind, InvitationStatus }

const invitedName = personName({
  ...NAME_RULES,
  tooShort: "Enter their full name.",
})

const NO_ROLE = "Choose at least one role."

const someRoles = z.array(z.enum(teamRoles)).min(1, NO_ROLE)

export const studentInvite = z.object({
  name: invitedName,
  email: emailField,
  roles: someRoles,
})

export type StudentInvite = z.input<typeof studentInvite>

export const supervisorInvite = supervisorFields.extend({
  title: supervisorTitle,
})

export type SupervisorInvite = z.input<typeof supervisorInvite>

// Their title is asked for as the supervisor's is, and never a phone number.
export const coSupervisorInvite = z.object({
  name: invitedName,
  email: emailField,
  title: supervisorTitle,
})

export type CoSupervisorInvite = z.input<typeof coSupervisorInvite>

export const observerKinds = ["observer", "mentor"] as const

export const observerInvite = z.object({
  name: invitedName,
  email: emailField,
  kind: z.enum(observerKinds, "Choose the kind."),
})

export type ObserverInvite = z.input<typeof observerInvite>

export const clientInvite = z.object({
  name: invitedName,
  email: emailField,
})

export type ClientInvite = z.input<typeof clientInvite>

// The roles of a student. The leader keeps Project Lead, so may have no other.
export const rolesFields = (isLeader: boolean) =>
  z.object({ roles: isLeader ? z.array(z.enum(teamRoles)) : someRoles })

export type RolesFields = z.input<ReturnType<typeof rolesFields>>

const typedLeader = z.object({
  leaderId: z.string(),
  leaves: z.enum(["yes", "no"], "Choose Yes or No."),
  roles: z.array(z.enum(teamRoles)),
})

// A new leader, and what becomes of the old one: they leave, or stay with the
// roles ticked.
export const leaderFields = typedLeader.superRefine(
  ({ leaderId, leaves, roles }, context) => {
    if (!z.uuid().safeParse(leaderId).success) {
      context.addIssue({
        code: "custom",
        path: ["leaderId"],
        message: "Choose the new leader.",
      })
    }

    if (leaves === "no" && roles.length === 0) {
      context.addIssue({ code: "custom", path: ["roles"], message: NO_ROLE })
    }
  }
)

export type LeaderFields = z.input<typeof typedLeader>

export const kindNames = {
  student: "Student",
  supervisor: "Supervisor",
  co_supervisor: "Co-supervisor",
  observer: "Observer",
  mentor: "Association mentor",
  client: "Client",
} as const satisfies Record<InvitationKind, string>

// "As supervisor".
export const asKind = {
  student: "a student",
  supervisor: "supervisor",
  co_supervisor: "a co-supervisor",
  observer: "an observer",
  mentor: "an association mentor",
  client: "a client",
} as const satisfies Record<InvitationKind, string>

export const statusNames = {
  pending: "Pending",
  accepted: "Accepted",
  declined: "Declined",
  withdrawn: "Withdrawn",
} as const satisfies Record<InvitationStatus, string>

// What the supervisor's dialog and box call the email and the title.
export const supervisorLabels = (teamKind: TeamKind) =>
  teamKind === "university_course"
    ? { email: "Institutional Email", title: "Academic Title" }
    : { email: "Email", title: "Job title and company" }
