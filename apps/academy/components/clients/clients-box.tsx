import { shownDay } from "@imhogen/engine/fields/shown-day"

import { EmptyState } from "@imhogen/ui/components/empty-state"
import {
  DataCell,
  DataRow,
  DataTable,
  TableBox,
} from "@imhogen/ui/components/sheet-table"
import { widthsOf } from "@imhogen/ui/lib/column-widths"
import {
  InviteClient,
  RemoveClient,
} from "@/components/clients/client-dialogs"
import {
  SendAgain,
  WithdrawInvitation,
} from "@/components/projects/people-dialogs"
import { NameCell } from "@/components/projects/team-cells"
import { buttonAfter } from "@/lib/groups"
import { statusNames } from "@/lib/invitation-fields"
import { dayOf } from "@/lib/project-calendar"
import type { TeamRow } from "@/lib/team-row"

const TITLE = "Clients"

const TITLE_ID = "clients-heading"

const INVITE_ID = "invite-client"

// Outside clients who read only approved work of the project. Shown while the
// plan in force includes the client portal, or while the project has a client
// or a client invitation. Removing still works on a closed or finished project,
// and after the plan ended.
export function ClientsBox({
  projectId,
  clients,
  mayInvite,
  mayChangePending,
  mayRemove,
}: {
  projectId: string
  clients: TeamRow[]
  mayInvite: boolean
  mayChangePending: boolean
  mayRemove: boolean
}) {
  const removable = clients.filter(
    ({ isOnProject, status }) =>
      (isOnProject && mayRemove) || (status === "pending" && mayChangePending)
  )

  const showChange = mayRemove && (mayChangePending || removable.length > 0)

  return (
    <TableBox title={TITLE} titleId={TITLE_ID}>
      {clients.length === 0 ? (
        <EmptyState
          size="inline"
          className="p-4"
          title="No clients yet"
          description={
            mayInvite
              ? "Press Invite client to share approved work."
              : undefined
          }
        />
      ) : (
        <DataTable
          label={TITLE}
          columns={[
            "SN",
            "Name",
            "Status",
            "Since",
            ...(showChange ? ["Change"] : []),
          ]}
          widths={widthsOf([
            "serial",
            "text",
            "short",
            "standard",
            ...(showChange ? (["text"] as const) : []),
          ])}
        >
          {clients.map((row, index) => {
            const focusAfter = buttonAfter(
              removable,
              removable.indexOf(row),
              mayInvite ? INVITE_ID : TITLE_ID
            )

            return (
              <DataRow key={row.id}>
                <DataCell label="SN">
                  <span className="tabular-nums">{index + 1}</span>
                </DataCell>
                <NameCell label="Name" row={row} />
                <DataCell label="Status">
                  <span
                    className={
                      row.status === "declined" ? "text-destructive" : undefined
                    }
                  >
                    {statusNames[row.status]}
                  </span>
                </DataCell>
                <DataCell label="Since">
                  <span className="whitespace-nowrap">
                    {shownDay(dayOf(row.since))}
                  </span>
                </DataCell>
                {showChange && (
                  <DataCell label="Change">
                    <div className="flex flex-wrap gap-2">
                      {row.isOnProject && (
                        <RemoveClient
                          projectId={projectId}
                          personId={row.id}
                          name={row.name}
                          focusAfter={focusAfter}
                        />
                      )}
                      {row.status === "pending" && mayChangePending && (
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
                  </DataCell>
                )}
              </DataRow>
            )
          })}
        </DataTable>
      )}
      {mayInvite && (
        <div className="border-t border-foreground/20 p-4">
          <InviteClient projectId={projectId} buttonId={INVITE_ID} />
        </div>
      )}
    </TableBox>
  )
}
