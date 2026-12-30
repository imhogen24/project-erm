import { shownDay } from "@imhogen/engine/fields/shown-day"
import { Fragment } from "react"

import { LookFace } from "@/components/look/face"
import { LookListName } from "@/components/look/list"
import {
  ChangeRoles,
  RemovePerson,
  SendAgain,
  WithdrawInvitation,
} from "@/components/projects/people-dialogs"
import { statusNames, type InvitationStatus } from "@/lib/invitation-fields"
import { dayOf } from "@/lib/project-calendar"
import { isTeamRole } from "@/lib/role-names"
import type { TeamRow } from "@/lib/team-row"

// What the lists of people on the Team page share.

// An email goes on to a second line after its @ first.
export function Email({ children }: { children: string }) {
  const [inbox, ...domain] = children.split("@")

  return (
    <span className="[overflow-wrap:anywhere]">
      {inbox}
      {domain.map((part) => (
        <Fragment key={part}>
          @<wbr />
          {part}
        </Fragment>
      ))}
    </span>
  )
}

export function PersonName({
  label,
  row: { name, email },
}: {
  label: string
  row: Pick<TeamRow, "name" | "email">
}) {
  return (
    <LookListName label={label} lead={<LookFace name={name} size="large" />}>
      <span className="look-list-title">{name}</span>
      {email && <Email>{email}</Email>}
    </LookListName>
  )
}

// Whether somebody answered. One who has not yet stands out, and one who said no is in red.
export function InviteStatus({ status }: { status: InvitationStatus }) {
  if (status === "pending") {
    return (
      <span data-open className="status-chip">
        {statusNames.pending}
      </span>
    )
  }

  return (
    <span className={status === "declined" ? "look-bad" : undefined}>
      {statusNames[status]}
    </span>
  )
}

export const SinceDay = ({ since }: { since: Date }) => (
  <span className="whitespace-nowrap">{shownDay(dayOf(since))}</span>
)

// The leader's buttons of a row. A declined invitation has none: it is over, and
// the person can be invited again.
export function RowButtons({
  projectId,
  row,
  focusAfter,
}: {
  projectId: string
  row: TeamRow
  focusAfter: string
}) {
  const isLeader = row.roles.includes("PL")

  return (
    <>
      {row.isOnProject && row.kind === "student" && (
        <ChangeRoles
          projectId={projectId}
          personId={row.id}
          name={row.name}
          roles={row.roles.filter(isTeamRole)}
          isLeader={isLeader}
        />
      )}
      {row.isOnProject && !isLeader && (
        <RemovePerson
          projectId={projectId}
          personId={row.id}
          name={row.name}
          focusAfter={focusAfter}
        />
      )}
      {row.status === "pending" && (
        <>
          <SendAgain
            projectId={projectId}
            invitationId={row.id}
            name={row.name}
          />
          <WithdrawInvitation
            projectId={projectId}
            invitationId={row.id}
            name={row.name}
            focusAfter={focusAfter}
          />
        </>
      )}
    </>
  )
}

export const hasRowButtons = ({ isOnProject, status }: TeamRow) =>
  isOnProject || status === "pending"
