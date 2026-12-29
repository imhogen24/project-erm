import { BackLink } from "@imhogen/ui/components/back-link"
import { EmptyState } from "@imhogen/ui/components/empty-state"
import { PageSheet } from "@imhogen/ui/components/page-sheet"
import {
  DataCell,
  DataRow,
  DataTable,
  FieldGrid,
  FieldItem,
  TableBox,
} from "@imhogen/ui/components/sheet-table"
import { widthsOf } from "@imhogen/ui/lib/column-widths"
import { AppFrame } from "@/components/app-frame"
import {
  CancelMeeting,
  ConfirmMeeting,
  DeleteMeeting,
  SendInvitationsAgain,
} from "@/components/meetings/meeting-buttons"
import { MeetingChip } from "@/components/meetings/meeting-chip"
import { ChangeMeeting } from "@/components/meetings/meeting-dialog"
import { Line, LineLink } from "@/components/table-line"
import { invitationStateNames } from "@/lib/meetings/invitation-state"
import { MEETING_STATE_ID } from "@/lib/meetings/page"
import { minutesStateNames } from "@/lib/minutes/words"
import { meetingPath, meetingsPath } from "@/lib/project-paths"
import { enterProject, myContext, orNotFound } from "@/lib/projects"
import { readMeeting } from "@/server/meetings/read-meetings"

// One meeting: what it is about, who is invited and, once confirmed, its minutes.
export default async function Page({
  params,
}: {
  params: Promise<{ projectId: string; meetingId: string }>
}) {
  const { projectId, meetingId } = await params
  const opened = await enterProject(projectId)

  const meeting = await orNotFound(
    readMeeting({ ctx: await myContext(), input: { projectId, meetingId } })
  )

  const { version, people, minutes, may, change } = meeting
  const seen = { projectId, meetingId, version }
  const hasInvitations = people.some(({ invitation }) => invitation)

  return (
    <AppFrame project={opened} current={meetingsPath(projectId)}>
      <PageSheet
        above={<BackLink href={meetingsPath(projectId)}>Meetings</BackLink>}
        title={meeting.title}
        below={<MeetingChip id={MEETING_STATE_ID} status={meeting.status} />}
        actions={
          (may.confirm || may.delete || may.cancel || change) &&
          (may.sendAgain ? (
            <SendInvitationsAgain
              seen={seen}
              before={
                <>
                  {may.delete && <DeleteMeeting seen={seen} />}
                  {may.cancel && <CancelMeeting seen={seen} />}
                </>
              }
              after={
                <>
                  {change && <ChangeMeeting {...seen} change={change} />}
                  {may.confirm && (
                    <ConfirmMeeting seen={seen} people={people.length} />
                  )}
                </>
              }
            />
          ) : (
            <>
              {may.delete && <DeleteMeeting seen={seen} />}
              {may.cancel && <CancelMeeting seen={seen} />}
              {change && <ChangeMeeting {...seen} change={change} />}
              {may.confirm && (
                <ConfirmMeeting seen={seen} people={people.length} />
              )}
            </>
          ))
        }
      >
        <div className="@container relative flex flex-col gap-6">
          <TableBox title="Details">
            <FieldGrid>
              <FieldItem label="Belongs to">
                <Line>{meeting.belongsTo}</Line>
              </FieldItem>
              <FieldItem label="Kind of meeting">
                <Line>{meeting.form}</Line>
              </FieldItem>
              <FieldItem label="When">
                <Line>{meeting.when}</Line>
              </FieldItem>
              <FieldItem label="Where">
                <Line typed>{meeting.where}</Line>
                {meeting.link && (
                  <a
                    href={meeting.link}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="w-fit [overflow-wrap:anywhere] underline underline-offset-4"
                  >
                    {meeting.link}
                  </a>
                )}
              </FieldItem>
              <FieldItem label="Agenda" wide>
                <Line typed>{meeting.agenda || "-"}</Line>
              </FieldItem>
              <FieldItem label="Planned by">
                <Line typed>{meeting.plannedBy}</Line>
              </FieldItem>
              {meeting.cancelled && (
                <>
                  <FieldItem label="Cancelled by">
                    <Line typed>{meeting.cancelled.by}</Line>
                  </FieldItem>
                  <FieldItem label="Cancelled on">
                    <Line>{meeting.cancelled.on}</Line>
                  </FieldItem>
                  <FieldItem label="Reason" wide>
                    <Line typed>{meeting.cancelled.reason}</Line>
                  </FieldItem>
                </>
              )}
            </FieldGrid>
          </TableBox>
          <TableBox title="People">
            <DataTable
              label="People"
              columns={[
                "Name",
                "Role",
                ...(hasInvitations ? ["Invitation"] : []),
              ]}
              widths={widthsOf([
                "text",
                "text",
                ...(hasInvitations ? (["short"] as const) : []),
              ])}
            >
              {people.map((person) => (
                <DataRow key={person.id}>
                  <DataCell label="Name">
                    <Line typed>{person.name}</Line>
                  </DataCell>
                  <DataCell label="Role">
                    <Line>{person.role}</Line>
                  </DataCell>
                  {person.invitation && (
                    <DataCell label="Invitation">
                      <Line>{invitationStateNames[person.invitation]}</Line>
                    </DataCell>
                  )}
                </DataRow>
              ))}
            </DataTable>
          </TableBox>
          {minutes !== undefined && (
            <TableBox title="Minutes">
              {minutes ? (
                <DataTable
                  label="Minutes"
                  columns={["Minutes", "State"]}
                  widths={widthsOf(["long", "short"])}
                >
                  <DataRow>
                    <DataCell label="Minutes">
                      <LineLink
                        typed
                        href={`${meetingPath(projectId, meetingId)}?minutes=${minutes.id}`}
                      >
                        {minutes.title || "No title"}
                      </LineLink>
                    </DataCell>
                    <DataCell label="State">
                      <Line>{minutesStateNames[minutes.state]}</Line>
                    </DataCell>
                  </DataRow>
                </DataTable>
              ) : (
                <EmptyState size="inline" title="No minutes" />
              )}
            </TableBox>
          )}
        </div>
      </PageSheet>
    </AppFrame>
  )
}
