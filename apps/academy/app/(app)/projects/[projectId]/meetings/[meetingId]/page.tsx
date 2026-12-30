import { NotebookIcon } from "@phosphor-icons/react/ssr"
import Link from "next/link"

import { BackLink } from "@imhogen/ui/components/back-link"
import { EmptyState } from "@imhogen/ui/components/empty-state"
import { PageSheet } from "@imhogen/ui/components/page-sheet"
import { AppFrame } from "@/components/app-frame"
import { LookDay } from "@/components/look/day"
import {
  LookDetail,
  LookDetails,
  LookFigure,
  LookFigures,
} from "@/components/look/details"
import { LookFace } from "@/components/look/face"
import {
  LookEntry,
  LookEntryFact,
  LookEntryName,
  LookEntryState,
  LookList,
} from "@/components/look/list"
import { LookPanel } from "@/components/look/panel"
import { LookPart } from "@/components/look/part"
import {
  CancelMeeting,
  ConfirmMeeting,
  DeleteMeeting,
  SendInvitationsAgain,
} from "@/components/meetings/meeting-buttons"
import { MeetingChip } from "@/components/meetings/meeting-chip"
import { ChangeMeeting } from "@/components/meetings/meeting-dialog"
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
        <div className="look-overview">
          <LookPanel step={3} className="flex items-start gap-4 p-4 md:p-5">
            <LookDay
              day={meeting.when}
              size="large"
              isOver={meeting.cancelled !== undefined}
            />
            <LookFigures className="look-figures-long min-w-0 flex-1">
              <LookFigure label="When">{meeting.when}</LookFigure>
              <LookFigure label="Where">
                {meeting.where}
                {meeting.link && (
                  <a
                    href={meeting.link}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="look-text-link block w-fit text-sm font-normal whitespace-normal!"
                  >
                    {meeting.link}
                  </a>
                )}
              </LookFigure>
            </LookFigures>
          </LookPanel>
          <div className="look-columns">
            <div className="look-parts">
              <LookPart title="Agenda">
                <p className="look-part-words whitespace-pre-line">
                  {meeting.agenda || "-"}
                </p>
              </LookPart>
              <LookPart title="People" count={people.length}>
                <LookList
                  label="People"
                  columns={[
                    "Name",
                    "Role",
                    ...(hasInvitations ? ["Invitation"] : []),
                  ]}
                  widths={
                    hasInvitations
                      ? "minmax(12rem, 1fr) minmax(8rem, 1fr) 5rem"
                      : "minmax(12rem, 1fr) minmax(8rem, 1fr)"
                  }
                >
                  {people.map((person) => (
                    <LookEntry key={person.id}>
                      <LookEntryName sign={<LookFace name={person.name} />}>
                        {person.name}
                      </LookEntryName>
                      <LookEntryFact>{person.role}</LookEntryFact>
                      {person.invitation && (
                        <LookEntryState>
                          {invitationStateNames[person.invitation]}
                        </LookEntryState>
                      )}
                    </LookEntry>
                  ))}
                </LookList>
              </LookPart>
              {minutes !== undefined && (
                <LookPart title="Minutes">
                  {minutes ? (
                    <LookList
                      label="Minutes"
                      columns={["Minutes", "State"]}
                      widths="minmax(0, 1fr) max-content"
                    >
                      <LookEntry opens>
                        <LookEntryName sign={<NotebookIcon aria-hidden />}>
                          <Link
                            href={`${meetingPath(projectId, meetingId)}?minutes=${minutes.id}`}
                            className="stretched-link"
                          >
                            {minutes.title || "No title"}
                          </Link>
                        </LookEntryName>
                        <LookEntryState>
                          <span className="status-chip">
                            {minutesStateNames[minutes.state]}
                          </span>
                        </LookEntryState>
                      </LookEntry>
                    </LookList>
                  ) : (
                    <EmptyState
                      size="inline"
                      className="px-2 py-3"
                      title="No minutes"
                    />
                  )}
                </LookPart>
              )}
            </div>
            <LookPart title="Details">
              <LookDetails>
                {meeting.cancelled && (
                  <>
                    <LookDetail label="Cancelled by">
                      {meeting.cancelled.by}
                    </LookDetail>
                    <LookDetail label="Cancelled on">
                      {meeting.cancelled.on}
                    </LookDetail>
                    <LookDetail label="Reason">
                      {meeting.cancelled.reason}
                    </LookDetail>
                  </>
                )}
                <LookDetail label="Belongs to">{meeting.belongsTo}</LookDetail>
                <LookDetail label="Kind of meeting">{meeting.form}</LookDetail>
                <LookDetail label="Planned by">{meeting.plannedBy}</LookDetail>
              </LookDetails>
            </LookPart>
          </div>
        </div>
      </PageSheet>
    </AppFrame>
  )
}
