import { isEngineError } from "@imhogen/engine/errors"
import { shownDay } from "@imhogen/engine/fields/shown-day"
import { notFound } from "next/navigation"

import { EmptyState } from "@imhogen/ui/components/empty-state"
import { PageSheet } from "@imhogen/ui/components/page-sheet"
import {
  DataCell,
  DataRow,
  DataTable,
  TableBox,
} from "@imhogen/ui/components/sheet-table"
import { widthsOf, type ColumnKind } from "@imhogen/ui/lib/column-widths"
import { cn } from "@imhogen/ui/lib/utils"
import { AppFrame } from "@/components/app-frame"
import {
  ProjectCell,
  SupervisorCell,
  TeamCell,
} from "@/components/supervisors/cells"
import {
  DecisionButtons,
  RefuseReplacement,
} from "@/components/supervisors/decision-dialogs"
import { ReplaceSupervisor } from "@/components/supervisors/replace-dialog"
import { Line } from "@/components/table-line"
import { listNames, SUPERVISORS_PATH } from "@/lib/groups"
import { supervisorLabels } from "@/lib/invitation-fields"
import { replacementReasonNames } from "@/lib/replacement-fields"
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

function emailWords(isUniversityEmail: boolean | undefined) {
  if (isUniversityEmail === undefined) {
    return "-"
  }

  return isUniversityEmail ? "University email" : "Other email"
}

function WaitingBox({
  title,
  requests,
  saysWhy = false,
}: {
  title: string
  requests: WaitingRequest[]
  // Why each is here, for what waits for IMHOGEN.
  saysWhy?: boolean
}) {
  const columns = [
    "SN",
    "Project",
    "Team",
    "Supervisor",
    "Email",
    "Waiting",
    ...(saysWhy ? ["Why it is here"] : []),
    "Decision",
  ]

  const kinds: ColumnKind[] = [
    "serial",
    "text",
    "text",
    "text",
    "standard",
    "standard",
    ...(saysWhy ? (["standard"] as const) : []),
    "short",
  ]

  return (
    <TableBox title={title}>
      {requests.length === 0 ? (
        <EmptyState size="inline" className="p-4" title="Nobody is waiting" />
      ) : (
        <DataTable
          label={title}
          columns={columns}
          widths={widthsOf(kinds)}
          keepsLast
        >
          {requests.map((request, index) => (
            <DataRow key={request.id}>
              <DataCell label="SN">
                <span className="tabular-nums">{index + 1}</span>
              </DataCell>
              <ProjectCell project={request.project} />
              <TeamCell team={request} />
              <SupervisorCell supervisor={request.supervisor} />
              <DataCell label="Email">
                <Line
                  className={cn(
                    request.isUniversityEmail === false && "text-destructive"
                  )}
                >
                  {emailWords(request.isUniversityEmail)}
                </Line>
              </DataCell>
              <DataCell label="Waiting">
                <Line>{request.waited}</Line>
                <Line quiet className="whitespace-nowrap">
                  {dayOf(request.askedAt)}
                </Line>
              </DataCell>
              {saysWhy && (
                <DataCell label="Why it is here">
                  <Line>
                    {request.imhogenReason &&
                      imhogenReasonNames[request.imhogenReason]}
                  </Line>
                </DataCell>
              )}
              <DataCell label="Decision">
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
              </DataCell>
            </DataRow>
          ))}
        </DataTable>
      )}
    </TableBox>
  )
}

const TYPED = "[overflow-wrap:anywhere] whitespace-pre-line"

function WhyReplaced({ why }: Pick<ReplacementSeen, "why">) {
  switch (why.kind) {
    case "asked":
      return (
        <>
          <Line>{replacementReasonNames[why.reason]}</Line>
          {why.details && (
            <Line quiet className={TYPED}>
              {why.details}
            </Line>
          )}
        </>
      )
    case "declined":
      return <Line className="text-destructive">{why.name} declined</Line>
    case "refused":
      return (
        <Line className="text-destructive">
          {why.name} can no longer supervise
        </Line>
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
  saysWith,
}: {
  teams: ReplacementSeen[]
  // Whom each waits for, for staff, who see them all.
  saysWith: boolean
}) {
  const title = "Supervisors to replace"

  return (
    <TableBox title={title}>
      {teams.length === 0 ? (
        <EmptyState size="inline" className="p-4" title="Nobody to replace" />
      ) : (
        <DataTable
          label={title}
          columns={[
            "SN",
            "Project",
            "Team",
            "Supervisor",
            "Reason",
            "Asked by",
            "Waiting",
            ...(saysWith ? ["With"] : []),
            "Decision",
          ]}
          widths={widthsOf([
            "serial",
            "text",
            "text",
            "text",
            "text",
            "standard",
            "standard",
            ...(saysWith ? (["standard"] as const) : []),
            "short",
          ])}
          keepsLast
        >
          {teams.map((team, index) => {
            const focusAfter = focusAfterReplacing(teams, index)

            return (
              <DataRow key={team.id}>
                <DataCell label="SN">
                  <span className="tabular-nums">{index + 1}</span>
                </DataCell>
                <ProjectCell project={team.project} />
                <TeamCell team={team} />
                <SupervisorCell supervisor={team.supervisor} />
                <DataCell label="Reason" className="@xl:min-w-48">
                  <WhyReplaced why={team.why} />
                </DataCell>
                <DataCell label="Asked by">
                  <Line>{team.why.kind === "asked" ? team.why.by : "-"}</Line>
                </DataCell>
                <DataCell label="Waiting">
                  <Line>{team.waited}</Line>
                  <Line quiet className="whitespace-nowrap">
                    {dayOf(team.waitingSince)}
                  </Line>
                </DataCell>
                {saysWith && (
                  <DataCell label="With">
                    <Line>
                      {team.waitsFor === "imhogen" ? "IMHOGEN" : "The contact"}
                    </Line>
                    {team.imhogenReason && (
                      <Line quiet>
                        {imhogenReasonNames[team.imhogenReason]}
                      </Line>
                    )}
                  </DataCell>
                )}
                <DataCell label="Decision">
                  <div className="flex gap-2 @xl:flex-col">
                    <ReplaceSupervisor
                      projectId={team.projectId}
                      project={team.project.name}
                      supervisor={team.supervisor?.name}
                      titleLabel={supervisorLabels(team.teamKind).title}
                      {...team.replace}
                      isWaiting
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
                  </div>
                </DataCell>
              </DataRow>
            )
          })}
        </DataTable>
      )}
    </TableBox>
  )
}

function DecidedBox({ requests }: { requests: DecidedRequest[] }) {
  return (
    // Takes the focus once the last waiting request is decided.
    <div id={DECIDED_ID} tabIndex={-1} className="outline-none">
      <TableBox title="Decided">
        {requests.length === 0 ? (
          <EmptyState
            size="inline"
            className="p-4"
            title="Nothing decided yet"
          />
        ) : (
          <DataTable
            label="Decided"
            columns={["SN", "Project", "Supervisor", "Result", "Decided"]}
            widths={widthsOf(["serial", "text", "text", "long", "standard"])}
          >
            {requests.map((request, index) => (
              <DataRow key={request.id}>
                <DataCell label="SN">
                  <span className="tabular-nums">{index + 1}</span>
                </DataCell>
                <ProjectCell project={request.project} />
                <SupervisorCell supervisor={request.supervisor} />
                <DataCell label="Result">
                  {request.reason ? (
                    <>
                      <Line className="text-destructive">{request.result}</Line>
                      <Line quiet className="whitespace-pre-line">
                        {request.reason}
                      </Line>
                    </>
                  ) : (
                    <Line>{request.result}</Line>
                  )}
                </DataCell>
                <DataCell label="Decided">
                  <Line className="whitespace-nowrap">
                    {dayOf(request.decidedAt)}
                  </Line>
                  <Line quiet>{request.decidedBy ?? "On the list"}</Line>
                </DataCell>
              </DataRow>
            ))}
          </DataTable>
        )}
      </TableBox>
    </div>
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

  return (
    <AppFrame current={SUPERVISORS_PATH}>
      <PageSheet
        title="Supervisors to confirm or replace"
        below={<p className="text-sm text-muted-foreground">{count} waiting</p>}
      >
        <div className="@container relative flex flex-col gap-6">
          {isStaff && (
            <WaitingBox
              title="Waiting for IMHOGEN"
              requests={forImhogen}
              saysWhy
            />
          )}
          <WaitingBox
            title={isStaff ? "Waiting for a contact" : "Waiting for you"}
            requests={forContact}
          />
          <ToReplaceBox teams={toReplace} saysWith={isStaff} />
          <DecidedBox requests={decided} />
        </div>
      </PageSheet>
    </AppFrame>
  )
}
