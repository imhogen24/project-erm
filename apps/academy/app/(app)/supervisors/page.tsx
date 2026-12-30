import { isEngineError } from "@imhogen/engine/errors"
import { shownDay } from "@imhogen/engine/fields/shown-day"
import { notFound } from "next/navigation"

import { PageSheet } from "@imhogen/ui/components/page-sheet"
import { LookChip } from "@/components/look/panel"
import { LookState } from "@/components/look/state"
import { AppFrame } from "@/components/app-frame"
import { LookBlock, LookNothing } from "@/components/look/block"
import {
  LookList,
  LookListAction,
  LookListFact,
  LookListPair,
  LookListRow,
  LookListState,
} from "@/components/look/list"
import { LookWait } from "@/components/look/wait"
import {
  ProjectFact,
  SupervisorName,
  TeamFact,
} from "@/components/supervisors/cells"
import {
  DecisionButtons,
  RefuseReplacement,
} from "@/components/supervisors/decision-dialogs"
import { ReplaceSupervisor } from "@/components/supervisors/replace-dialog"
import { Line } from "@/components/table-line"
import { listNames, SUPERVISORS_PATH } from "@/lib/groups"
import { supervisorLabels } from "@/lib/invitation-fields"
import {
  lastChosenText,
  replacementReasonNames,
} from "@/lib/replacement-fields"
import { requireSession } from "@/lib/session"
import {
  confirmButtonId,
  DECIDED_ID,
  imhogenReasonNames,
  replaceButtonId,
} from "@/lib/supervisor-requests"
import { getDatabase } from "@/server/database"
import {
  listRequests,
  type DecidedRequest,
  type WaitingRequest,
} from "@/server/supervisors/read-requests"
import type { ReplacementSeen } from "@/server/supervisors/read-replacements"

const dayOf = (time: Date) => shownDay(time.toISOString().slice(0, 10))

// Where the keyboard goes on once the request at `index` is decided. Confirming
// one may confirm others for the same person, so each of the rest is named: the
// next ones first, then the ones before, then the Decided box.
function focusAfter(requests: WaitingRequest[], index: number): string[] {
  return [
    ...requests.slice(index + 1),
    ...requests.slice(0, index).toReversed(),
  ]
    .map(({ id }) => confirmButtonId(id))
    .concat(DECIDED_ID)
}

// How long it has waited, and since when.
function WaitingFact({ since, now }: { since: Date; now: Date }) {
  return (
    <LookListFact label="Waiting">
      <LookWait since={since} now={now} />
      <span className="whitespace-nowrap">{dayOf(since)}</span>
    </LookListFact>
  )
}

function WaitingBox({
  title,
  requests,
  now,
  saysWhy = false,
}: {
  title: string
  requests: WaitingRequest[]
  now: Date
  // Why each is here, for what waits for IMHOGEN.
  saysWhy?: boolean
}) {
  return (
    <LookBlock title={title} count={requests.length || undefined}>
      {requests.length === 0 ? (
        <LookNothing title="Nobody is waiting" />
      ) : (
        <LookList
          label={title}
          columns={{
            name: "Supervisor",
            state: "Email",
            facts: [
              "Project",
              "Team",
              "Waiting",
              ...(saysWhy ? ["Why it is here"] : []),
            ],
            action: "Decision",
          }}
          template="minmax(0, 1fr) minmax(0, 1.1fr) 12rem 8.5rem minmax(10rem, max-content)"
        >
          {requests.map((request, index) => (
            <LookListRow
              key={request.id}
              name={<SupervisorName supervisor={request.supervisor} />}
              state={
                <LookListState label="Email">
                  {request.isUniversityEmail !== undefined && (
                    <LookChip>
                      {request.isUniversityEmail
                        ? "University email"
                        : "Other email"}
                    </LookChip>
                  )}
                </LookListState>
              }
              facts={
                <>
                  <LookListPair>
                    <ProjectFact project={request.project} />
                    <TeamFact team={request} />
                  </LookListPair>
                  <LookListPair>
                    <WaitingFact since={request.askedAt} now={now} />
                    {saysWhy && (
                      <LookListFact label="Why it is here">
                        {request.imhogenReason &&
                          imhogenReasonNames[request.imhogenReason]}
                      </LookListFact>
                    )}
                  </LookListPair>
                </>
              }
              action={
                <LookListAction label="Decision">
                  <DecisionButtons
                    requestId={request.id}
                    supervisor={request.supervisor.name}
                    titleLabel={
                      listNames[
                        request.teamKind === "university_course"
                          ? "department"
                          : "association"
                      ].personTitle
                    }
                    asks={request.asks}
                    focusAfter={focusAfter(requests, index)}
                  />
                </LookListAction>
              }
            />
          ))}
        </LookList>
      )}
    </LookBlock>
  )
}

function WhyReplaced({ why }: Pick<ReplacementSeen, "why">) {
  switch (why.kind) {
    case "asked":
      return (
        <>
          <span className="text-(--text-body)">
            {replacementReasonNames[why.reason]}
          </span>
          {why.details && <Line typed>{why.details}</Line>}
        </>
      )
    case "declined":
    case "refused":
    case "unanswered":
      return (
        <LookState kind="supervisor" is="lost">
          {lastChosenText(why)}
        </LookState>
      )
  }
}

// Where the keyboard goes on once a row is decided: the next rows, the ones
// before, then the Decided box.
const focusAfterReplacing = (teams: ReplacementSeen[], index: number) =>
  [...teams.slice(index + 1), ...teams.slice(0, index).toReversed()]
    .map(({ projectId }) => replaceButtonId(projectId))
    .concat(DECIDED_ID)

function ToReplaceBox({
  teams,
  now,
  saysWith,
}: {
  teams: ReplacementSeen[]
  now: Date
  // Whom each waits for, for staff, who see them all.
  saysWith: boolean
}) {
  const title = "Supervisors to replace"

  return (
    <LookBlock title={title} count={teams.length || undefined}>
      {teams.length === 0 ? (
        <LookNothing title="Nobody to replace" />
      ) : (
        <LookList
          label={title}
          columns={{
            name: "Supervisor",
            facts: [
              "Project",
              "Team",
              "Reason",
              "Asked by",
              "Waiting",
              ...(saysWith ? ["With"] : []),
            ],
            action: "Decision",
          }}
          template="minmax(0, 1fr) minmax(0, 1.1fr) minmax(0, 1fr) 12rem minmax(10rem, max-content)"
        >
          {teams.map((team, index) => {
            const focusAfter = focusAfterReplacing(teams, index)

            return (
              <LookListRow
                key={team.id}
                name={<SupervisorName supervisor={team.supervisor} />}
                facts={
                  <>
                    <LookListPair>
                      <ProjectFact project={team.project} />
                      <TeamFact team={team} />
                    </LookListPair>
                    <LookListPair>
                      <LookListFact label="Reason">
                        <WhyReplaced why={team.why} />
                      </LookListFact>
                      <LookListFact label="Asked by" says>
                        {team.why.kind === "asked" && team.why.by}
                      </LookListFact>
                    </LookListPair>
                    <LookListPair>
                      <WaitingFact since={team.waitingSince} now={now} />
                      {saysWith && (
                        <LookListFact label="With" says>
                          <span>
                            {team.waitsFor === "imhogen"
                              ? "IMHOGEN"
                              : "The contact"}
                          </span>
                          {team.imhogenReason && (
                            <Line quiet>
                              {imhogenReasonNames[team.imhogenReason]}
                            </Line>
                          )}
                        </LookListFact>
                      )}
                    </LookListPair>
                  </>
                }
                action={
                  <LookListAction label="Decision">
                    <ReplaceSupervisor
                      projectId={team.projectId}
                      project={team.project.name}
                      supervisor={team.supervisor?.name}
                      titleLabel={supervisorLabels(team.teamKind).title}
                      {...team.replace}
                      isNeeded
                      focusAfter={focusAfter}
                    />
                    {team.mayRefuse && team.supervisor && (
                      <RefuseReplacement
                        projectId={team.projectId}
                        replacementId={team.id}
                        supervisor={team.supervisor.name}
                        focusAfter={focusAfter}
                      />
                    )}
                  </LookListAction>
                }
              />
            )
          })}
        </LookList>
      )}
    </LookBlock>
  )
}

function DecidedBox({ requests }: { requests: DecidedRequest[] }) {
  return (
    // Takes the focus once the last waiting request is decided.
    <LookBlock
      id={DECIDED_ID}
      title="Decided"
      count={requests.length || undefined}
      isQuiet
    >
      {requests.length === 0 ? (
        <LookNothing title="Nothing decided yet" />
      ) : (
        <LookList
          label="Decided"
          columns={{
            name: "Supervisor",
            facts: ["Project", "Result", "Decided"],
          }}
          template="minmax(0, 1fr) minmax(0, 1.1fr) minmax(0, 1.2fr) 10rem"
        >
          {requests.map((request) => (
            <LookListRow
              key={request.id}
              name={<SupervisorName supervisor={request.supervisor} />}
              facts={
                <>
                  <ProjectFact project={request.project} />
                  <LookListFact label="Result">
                    <LookState kind="supervisor" is={request.is}>
                      {request.result}
                    </LookState>
                    {request.reason && <Line typed>{request.reason}</Line>}
                  </LookListFact>
                  <LookListFact label="Decided">
                    <span className="whitespace-nowrap">
                      {dayOf(request.decidedAt)}
                    </span>
                    <span>{request.decidedBy ?? "On the list"}</span>
                  </LookListFact>
                </>
              }
            />
          ))}
        </LookList>
      )}
    </LookBlock>
  )
}

async function readRequests() {
  const session = await requireSession()

  try {
    return await listRequests({
      ctx: { database: getDatabase(), actor: session.user.id },
    })
  } catch (error) {
    if (isEngineError(error, "NOT_FOUND")) {
      notFound()
    }

    throw error
  }
}

// The supervisors who wait to be confirmed or replaced, for the contacts of a department or
// an association and for IMHOGEN's staff. Anyone else gets the 404.
export default async function Page() {
  const { isStaff, forImhogen, forContact, toReplace, decided, count } =
    await readRequests()

  const now = new Date()

  return (
    <AppFrame current={SUPERVISORS_PATH}>
      <PageSheet
        title="Supervisors to confirm or replace"
        below={<p className="look-beside">{count} waiting</p>}
      >
        <div className="look-page">
          {isStaff && (
            <WaitingBox
              now={now}
              title="Waiting for IMHOGEN"
              requests={forImhogen}
              saysWhy
            />
          )}
          <WaitingBox
            title={isStaff ? "Waiting for a contact" : "Waiting for you"}
            requests={forContact}
            now={now}
          />
          <ToReplaceBox now={now} teams={toReplace} saysWith={isStaff} />
          <DecidedBox requests={decided} />
        </div>
      </PageSheet>
    </AppFrame>
  )
}
