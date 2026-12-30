import { NotebookIcon } from "@phosphor-icons/react/ssr"
import Link from "next/link"

import { BackLink } from "@imhogen/ui/components/back-link"
import { PageSheet } from "@imhogen/ui/components/page-sheet"
import { AppFrame } from "@/components/app-frame"
import { LookDay } from "@/components/look/day"
import { LookBlock, LookNothing } from "@/components/look/block"
import { LookDetail, LookDetails } from "@/components/look/details"
import { LookFace } from "@/components/look/face"
import {
  LookList,
  LookListFact,
  LookListName,
  LookListRow,
  LookListState,
} from "@/components/look/list"
import { LookPanel } from "@/components/look/panel"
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
            <LookDetails className="look-figures min-w-0 flex-1">
              <LookDetail label="When">{meeting.when}</LookDetail>
              <LookDetail label="Where">
                {meeting.where}
                {meeting.link && (
                  <a
                    href={meeting.link}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="look-text-link w-fit text-sm font-normal whitespace-normal!"
                  >
                    {meeting.link}
                  </a>
                )}
              </LookDetail>
            </LookDetails>
          </LookPanel>
          <div className="look-columns">
            <div className="look-page">
              <LookBlock title="Agenda">
                <p className="look-words whitespace-pre-line">
                  {meeting.agenda || "-"}
                </p>
              </LookBlock>
              <LookBlock title="People" count={people.length}>
                <LookList
                  label="People"
                  columns={{
                    name: "Name",
                    facts: ["Role"],
                    state: hasInvitations ? "Invitation" : undefined,
                  }}
                  template={`minmax(12rem, 1fr) minmax(8rem, 1fr)${hasInvitations ? " 5rem" : ""}`}
                >
                  {people.map((person) => (
                    <LookListRow
                      key={person.id}
                      name={
                        <LookListName
                          label="Name"
                          lead={<LookFace name={person.name} size="large" />}
                        >
                          <span className="look-list-title">{person.name}</span>
                        </LookListName>
                      }
                      state={
                        person.invitation && (
                          <LookListState label="Invitation">
                            <span>
                              {invitationStateNames[person.invitation]}
                            </span>
                          </LookListState>
                        )
                      }
                      facts={
                        <LookListFact label="Role">{person.role}</LookListFact>
                      }
                    />
                  ))}
                </LookList>
              </LookBlock>
              {minutes !== undefined && (
                <LookBlock title="Minutes">
                  {minutes ? (
                    <LookList
                      label="Minutes"
                      columns={{ name: "Minutes", state: "State" }}
                      template="minmax(0, 1fr) max-content"
                      className="look-list-signs"
                    >
                      <LookListRow
                        opens
                        name={
                          <LookListName label="Minutes" lead={<NotebookIcon />}>
                            <Link
                              href={`${meetingPath(projectId, meetingId)}?minutes=${minutes.id}`}
                              className="look-list-title stretched-link"
                            >
                              {minutes.title || "No title"}
                            </Link>
                          </LookListName>
                        }
                        state={
                          <LookListState label="State">
                            <span className="status-chip">
                              {minutesStateNames[minutes.state]}
                            </span>
                          </LookListState>
                        }
                      />
                    </LookList>
                  ) : (
                    <LookNothing title="No minutes" />
                  )}
                </LookBlock>
              )}
            </div>
            <LookBlock title="Details">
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
                      <span className="whitespace-pre-line">
                        {meeting.cancelled.reason}
                      </span>
                    </LookDetail>
                  </>
                )}
                <LookDetail label="Belongs to">{meeting.belongsTo}</LookDetail>
                <LookDetail label="Kind of meeting">{meeting.form}</LookDetail>
                <LookDetail label="Planned by">{meeting.plannedBy}</LookDetail>
              </LookDetails>
            </LookBlock>
          </div>
        </div>
      </PageSheet>
    </AppFrame>
  )
}
