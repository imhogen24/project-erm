import { DataCell } from "@imhogen/ui/components/sheet-table"
import {
  ChangeRoles,
  RemovePerson,
  SendAgain,
  WithdrawInvitation,
} from "@/components/projects/people-dialogs"
import { isTeamRole } from "@/lib/role-names"
import type { TeamRow } from "@/lib/team-row"

// What the tables of people on the Team page share.

export const quiet = "text-sm text-muted-foreground"

export function NameCell({ label, row }: { label: string; row: TeamRow }) {
  return (
    <DataCell label={label}>
      <span className="[overflow-wrap:anywhere]">{row.name}</span>
      {row.email && (
        <span className={`${quiet} [overflow-wrap:anywhere]`}>{row.email}</span>
      )}
    </DataCell>
  )
}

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
    <div className="flex flex-wrap gap-2">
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
    </div>
  )
}
