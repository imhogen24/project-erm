import { shownDay } from "@imhogen/engine/fields/shown-day"
import { CheckIcon } from "@phosphor-icons/react/ssr"
import type { ReactNode } from "react"

import { LookBlock } from "@/components/look/block"
import { LookDetail, LookDetails } from "@/components/look/details"
import { LookFace } from "@/components/look/face"
import { LookChip, LookPanel } from "@/components/look/panel"
import { InviteSupervisor } from "@/components/projects/invite-dialogs"
import {
  SendAgain,
  WithdrawSupervisor,
} from "@/components/projects/people-dialogs"
import {
  AskForReplacement,
  AskToStop,
  SuggestSupervisor,
  WithdrawReplacement,
} from "@/components/projects/replacement-dialogs"
import { Email, InviteStatus, SinceDay } from "@/components/projects/team-cells"
import { supervisorLabels } from "@/lib/invitation-fields"
import { dayOf } from "@/lib/project-calendar"
import {
  lastChosenText,
  replacementReasonNames,
  waitsForName,
} from "@/lib/replacement-fields"
import { imhogenReasonNames } from "@/lib/supervisor-requests"
import type { Team, TeamSupervisor } from "@/lib/work-screens"

const INVITE_SUPERVISOR_ID = "invite-supervisor"

const waitsFor = {
  university_course: "Waiting for the department contact",
  student_association: "Waiting for the association contact",
  independent: "Waiting for IMHOGEN",
} as const

type TeamKind = keyof typeof waitsFor

const Quiet = ({ children }: { children: ReactNode }) => (
  <span className="text-sm whitespace-pre-line text-muted-foreground">
    {children}
  </span>
)

function Confirmation({
  teamKind,
  confirmation,
}: {
  teamKind: TeamKind
  confirmation: TeamSupervisor["confirmation"]
}) {
  switch (confirmation.status) {
    case "confirmed":
      return (
        <LookChip>
          <CheckIcon aria-hidden className="size-3.5 text-(--look-mark)" />
          Confirmed
        </LookChip>
      )
    case "refused":
      return (
        <>
          <span className="look-bad">Not confirmed</span>
          <Quiet>{confirmation.reason}</Quiet>
        </>
      )
    case "waiting":
      return confirmation.waitsFor === "contact" ? (
        <span data-open className="status-chip whitespace-normal">
          {waitsFor[teamKind]}
        </span>
      ) : (
        <>
          <span data-open className="status-chip">
            Waiting for IMHOGEN
          </span>
          <Quiet>{imhogenReasonNames[confirmation.waitsFor]}</Quiet>
        </>
      )
  }
}

type Suggested = { name: string; email: string }

function SuggestedDetail({ suggested }: { suggested?: Suggested }) {
  return (
    <LookDetail label="Someone who could take over">
      {suggested ? (
        <>
          <span>{suggested.name}</span>
          <Quiet>{suggested.email}</Quiet>
        </>
      ) : (
        <span>-</span>
      )}
    </LookDetail>
  )
}

// What became of the wish for another supervisor, under who supervises: a request
// that waits, somebody who must be chosen again, or the last refusal.
function ReplacementDetails({
  teamKind,
  replacement: { asked, choosing, refused, maySuggest },
}: {
  teamKind: TeamKind
  replacement: Team["replacement"]
}) {
  if (asked) {
    return (
      <LookDetails>
        <LookDetail label="Replacement asked">
          <span>{replacementReasonNames[asked.reason]}</span>
          <Quiet>
            {asked.askedBy}, {shownDay(dayOf(asked.askedAt))}
          </Quiet>
        </LookDetail>
        <LookDetail label="Waiting for">
          <span>{waitsForName(asked.waitsFor, teamKind)}</span>
        </LookDetail>
        {maySuggest && <SuggestedDetail suggested={asked.suggested} />}
        {asked.details && (
          <LookDetail
            label="What happened (the supervisor does not see this)"
            isWide
          >
            <span className="max-w-(--look-form) whitespace-pre-line">
              {asked.details}
            </span>
          </LookDetail>
        )}
      </LookDetails>
    )
  }

  if (choosing) {
    return (
      <LookDetails>
        <LookDetail label="New supervisor needed">
          <span className="look-bad">{lastChosenText(choosing)}</span>
        </LookDetail>
        <LookDetail label="Waiting for">
          <span>{waitsForName(choosing.waitsFor, teamKind)}</span>
        </LookDetail>
        <SuggestedDetail suggested={choosing.suggested} />
      </LookDetails>
    )
  }

  return refused ? (
    <LookDetails>
      <LookDetail label="Replacement asked" isWide>
        <span className="look-bad">Not replaced</span>
        <Quiet>{refused.reason}</Quiet>
        <Quiet>{shownDay(dayOf(refused.at))}</Quiet>
      </LookDetail>
    </LookDetails>
  ) : null
}

// Who approves the phases, first on the page. While there is nobody this is the one thing
// with light on it, as no phase can open without one.
export function SupervisorCard({
  projectId,
  project,
  teamKind,
  supervisor,
  replacement,
  mayInvite,
  mayChange,
}: {
  projectId: string
  project: string
  teamKind: TeamKind
  supervisor?: TeamSupervisor
  replacement: Team["replacement"]
  // The leader's, on an open project.
  mayInvite: boolean
  mayChange: boolean
}) {
  const labels = supervisorLabels(teamKind)

  const isAsked =
    supervisor !== undefined && supervisor.confirmation.status !== "refused"

  const { asked, choosing, refused, mayAsk, maySuggest, mayStop } = replacement

  // Nobody supervises, and nobody was asked who still may.
  const isMissing = !isAsked && !choosing

  const invite = mayChange && (
    <InviteSupervisor
      projectId={projectId}
      buttonId={INVITE_SUPERVISOR_ID}
      button={supervisor ? "Invite someone else" : "Invite supervisor"}
      labels={labels}
      isFirst={isMissing}
    />
  )

  const hasButtons =
    mayChange ||
    (mayInvite && supervisor?.invitationId !== undefined) ||
    mayAsk !== undefined ||
    maySuggest ||
    asked?.mayWithdraw ||
    mayStop

  return (
    <LookBlock title="Supervisor">
      <LookPanel className={isMissing ? "look-card look-missing" : "look-card"}>
        {supervisor ? (
          <>
            <div className="look-card-top">
              <LookFace
                name={supervisor.name}
                size="large"
                className="size-11 text-sm"
              />
              <div className="look-card-words">
                <span className="look-card-name">{supervisor.name}</span>
                <span className="text-sm [overflow-wrap:anywhere] text-muted-foreground">
                  <span className="sr-only">{labels.title}: </span>
                  {supervisor.title ?? "-"}
                </span>
              </div>
            </div>
            <LookDetails className="look-card-part">
              <LookDetail label="Confirmation">
                <span className="flex flex-col items-start gap-1">
                  <Confirmation
                    teamKind={teamKind}
                    confirmation={supervisor.confirmation}
                  />
                </span>
              </LookDetail>
              <LookDetail label="Invite Status">
                <span className="flex flex-wrap items-center gap-x-2">
                  <InviteStatus status={supervisor.invite.status} />
                  <span className="text-sm text-muted-foreground">
                    <SinceDay since={supervisor.invite.since} />
                  </span>
                </span>
              </LookDetail>
              {supervisor.email && (
                <LookDetail label={labels.email}>
                  <Email>{supervisor.email}</Email>
                </LookDetail>
              )}
              {supervisor.phone && (
                <LookDetail label="Phone / WhatsApp">
                  <span className="tabular-nums">{supervisor.phone}</span>
                </LookDetail>
              )}
            </LookDetails>
          </>
        ) : (
          <div className="look-card-top items-center">
            <span aria-hidden className="look-seat size-11" />
            <div className="look-card-words">
              <span className="look-card-name">No supervisor yet</span>
              {!choosing && (
                <span className="text-sm text-muted-foreground">
                  No phase opens without one.
                </span>
              )}
            </div>
            {/* Nothing else stands between the reader and the one step to take. */}
            {isMissing && invite}
          </div>
        )}
        {(asked || choosing || refused) && (
          <div className="look-card-part">
            <ReplacementDetails teamKind={teamKind} replacement={replacement} />
          </div>
        )}
        {hasButtons && (supervisor || !isMissing) && (
          <div className="look-card-part look-card-buttons">
            {invite}
            {mayInvite && supervisor?.invitationId && (
              <SendAgain
                projectId={projectId}
                invitationId={supervisor.invitationId}
                name={supervisor.name}
                size="default"
              />
            )}
            {mayChange && isAsked && (
              <WithdrawSupervisor
                projectId={projectId}
                name={supervisor.name}
                focusAfter={INVITE_SUPERVISOR_ID}
              />
            )}
            {mayAsk && <AskForReplacement projectId={projectId} {...mayAsk} />}
            {maySuggest && <SuggestSupervisor projectId={projectId} />}
            {asked?.mayWithdraw && (
              <WithdrawReplacement
                projectId={projectId}
                replacementId={asked.id}
                by={asked.by}
              />
            )}
            {mayStop && <AskToStop projectId={projectId} project={project} />}
          </div>
        )}
      </LookPanel>
    </LookBlock>
  )
}
