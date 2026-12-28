import { shownDay } from "@imhogen/engine/fields/shown-day"

import { EmptyState } from "@imhogen/ui/components/empty-state"
import {
  DataCell,
  DataRow,
  DataTable,
  TableBox,
} from "@imhogen/ui/components/sheet-table"
import { widthsOf } from "@imhogen/ui/lib/column-widths"
import { InviteCoSupervisor } from "@/components/projects/invite-dialogs"
import { NameCell, RowButtons } from "@/components/projects/team-cells"
import { buttonAfter } from "@/lib/groups"
import { statusNames } from "@/lib/invitation-fields"
import { dayOf } from "@/lib/project-calendar"
import type { TeamRow } from "@/lib/team-row"

const TITLE = "Co-supervisors"

const INVITE_ID = "invite-co-supervisor"

// Those who supervise beside the lead supervisor and decide nothing. They stay once the
// plan ended, and then nobody new is invited.
export function CoSupervisorsBox({
  projectId,
  titleLabel,
  coSupervisors,
  mayChange,
  mayInvite,
  nextButtonId,
}: {
  projectId: string
  // What the dialog calls their title.
  titleLabel: string
  coSupervisors: TeamRow[]
  mayChange: boolean
  mayInvite: boolean
  // Where the keyboard goes on to once the last one is removed and nobody new can be
  // invited, as the box goes too.
  nextButtonId: string
}) {
  // Those with a button that takes them away, where the keyboard goes on to.
  const removable = coSupervisors.filter(({ status }) => status !== "declined")

  return (
    <TableBox title={TITLE}>
      {coSupervisors.length === 0 ? (
        <EmptyState
          size="inline"
          className="p-4"
          title="No co-supervisors yet"
          description={
            mayInvite
              ? "Press Invite co-supervisor to let another supervisor read and comment."
              : undefined
          }
        />
      ) : (
        <DataTable
          label={TITLE}
          columns={[
            "SN",
            "Name",
            "Title",
            "Status",
            "Since",
            ...(mayChange ? ["Change"] : []),
          ]}
          widths={widthsOf([
            "serial",
            "text",
            "text",
            "short",
            "standard",
            ...(mayChange ? (["text"] as const) : []),
          ])}
        >
          {coSupervisors.map((row, index) => (
            <DataRow key={row.id}>
              <DataCell label="SN">
                <span className="tabular-nums">{index + 1}</span>
              </DataCell>
              <NameCell label="Name" row={row} />
              <DataCell label="Title">
                <span className="[overflow-wrap:anywhere]">
                  {row.title ?? "-"}
                </span>
              </DataCell>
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
              {mayChange && (
                <DataCell label="Change">
                  <RowButtons
                    projectId={projectId}
                    row={row}
                    focusAfter={buttonAfter(
                      removable,
                      removable.indexOf(row),
                      mayInvite ? INVITE_ID : nextButtonId
                    )}
                  />
                </DataCell>
              )}
            </DataRow>
          ))}
        </DataTable>
      )}
      {mayInvite && (
        <div className="border-t border-foreground/20 p-4">
          <InviteCoSupervisor
            projectId={projectId}
            buttonId={INVITE_ID}
            titleLabel={titleLabel}
          />
        </div>
      )}
    </TableBox>
  )
}
