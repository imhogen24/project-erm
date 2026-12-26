import { isEngineError } from "@imhogen/engine/errors"
import { shownDay } from "@imhogen/engine/fields/shown-day"
import { notFound } from "next/navigation"
import type { ReactNode } from "react"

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
import { DecisionButtons } from "@/components/supervisors/decision-dialogs"
import { listNames, SUPERVISORS_PATH } from "@/lib/groups"
import { requireSession } from "@/lib/session"
import {
  confirmButtonId,
  DECIDED_ID,
  imhogenReasonNames,
  teamKindNames,
} from "@/lib/supervisor-requests"
import { getDatabase } from "@/server/database"
import {
  listRequests,
  type DecidedRequest,
  type WaitingRequest,
} from "@/server/supervisors/read-requests"

const dayOf = (time: Date) => shownDay(time.toISOString().slice(0, 10))

// A line of a cell. A long word breaks only where a row is a card: it counts
// towards its column's width, so it stays whole in a table.
function Line({
  quiet = false,
  className,
  children,
}: {
  quiet?: boolean
  className?: string
  children: ReactNode
}) {
  return (
    <span
      className={cn(
        "break-words",
        quiet && "text-sm text-muted-foreground",
        className
      )}
    >
      {children}
    </span>
  )
}

function ProjectCell({ project }: Pick<WaitingRequest, "project">) {
  return (
    <DataCell label="Project">
      <Line>{project.name}</Line>
      <Line quiet className="whitespace-nowrap tabular-nums">
        {project.code}
      </Line>
    </DataCell>
  )
}

function SupervisorCell({ supervisor }: Pick<WaitingRequest, "supervisor">) {
  // A long email goes on to a second line after its @, and nowhere else.
  const [inbox, domain] = supervisor.email.split("@")

  return (
    <DataCell label="Supervisor">
      <Line>{supervisor.name}</Line>
      <Line quiet>
        {inbox}@<wbr />
        {domain}
      </Line>
      {supervisor.phone && (
        <Line quiet className="tabular-nums">
          {supervisor.phone}
        </Line>
      )}
    </DataCell>
  )
}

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
              <DataCell label="Team">
                <Line>{teamKindNames[request.teamKind]}</Line>
                {request.group && <Line quiet>{request.group}</Line>}
                <Line quiet>{request.students.join(", ")}</Line>
              </DataCell>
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
                      <Line className="text-destructive">Refused</Line>
                      <Line quiet className="whitespace-pre-line">
                        {request.reason}
                      </Line>
                    </>
                  ) : (
                    <Line>Confirmed</Line>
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

// The supervisors who wait to be confirmed, for the contacts of a department or
// an association and for IMHOGEN's staff. Anyone else gets the 404.
export default async function Page() {
  const { isStaff, forImhogen, forContact, decided, count } =
    await readRequests()

  return (
    <AppFrame current={SUPERVISORS_PATH}>
      <PageSheet
        title="Supervisors to confirm"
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
          <DecidedBox requests={decided} />
        </div>
      </PageSheet>
    </AppFrame>
  )
}
