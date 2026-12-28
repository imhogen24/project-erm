import Link from "next/link"

import { EmptyState } from "@imhogen/ui/components/empty-state"
import {
  DataCell,
  DataRow,
  DataTable,
  TableBox,
} from "@imhogen/ui/components/sheet-table"
import { Button } from "@imhogen/ui/components/ui/button"
import { widthsOf } from "@imhogen/ui/lib/column-widths"
import { StateChip } from "@/components/projects/state-chip"
import { Line } from "@/components/table-line"
import { phaseCode } from "@/lib/phase-changes"
import { versionName } from "@/lib/phase-state"
import {
  finishedMachinePath,
  projectPath,
  startLinkedPath,
} from "@/lib/project-paths"
import { phaseTitle, routes } from "@/lib/project-routes"
import type { LinkedRow } from "@/lib/linked-rows"

const NOTE_ID = "why-none"

const statusNames = {
  waiting: "Waiting",
  started: "Started",
  finished: "Finished",
} as const satisfies Record<LinkedRow["status"], string>

function StatusCell({
  projectId,
  row: { result, status, linked, mayOpen, sentBack },
}: {
  projectId: string
  row: LinkedRow
}) {
  return (
    <DataCell label="Status">
      <Line>{statusNames[status]}</Line>
      {linked && (
        <>
          {mayOpen ? (
            <Link
              href={projectPath(linked.projectId)}
              className="w-fit text-sm [overflow-wrap:anywhere] underline-offset-4 hover:underline"
            >
              {linked.title}
            </Link>
          ) : (
            <Line typed quiet>
              {linked.title}
            </Line>
          )}
          <Line quiet className="whitespace-nowrap tabular-nums">
            {linked.code}
          </Line>
          <StateChip state={linked.state} />
        </>
      )}
      {sentBack &&
        (sentBack.refused ? (
          <Line quiet>{sentBack.refused}</Line>
        ) : (
          <Link
            href={finishedMachinePath(projectId, result.id)}
            aria-label={`Size and parts list of ${result.id} ${result.name}`}
            className="w-fit text-sm underline underline-offset-4"
          >
            Size and parts list
          </Link>
        ))}
    </DataCell>
  )
}

function StartCell({
  projectId,
  row: { result, start },
  whyNone,
}: {
  projectId: string
  row: LinkedRow
  whyNone?: string
}) {
  if (!start) {
    return <Line>-</Line>
  }

  const name = `Start ${result.id} ${result.name}`

  if (!start.refused) {
    return (
      <Button asChild className="w-fit">
        <Link href={startLinkedPath(projectId, result.id)} aria-label={name}>
          Start
        </Link>
      </Button>
    )
  }

  const reasonId = `why-not-${result.id}`

  return (
    <>
      <Button
        className="w-fit"
        disabled
        aria-label={name}
        aria-describedby={whyNone ? NOTE_ID : reasonId}
      >
        Start
      </Button>
      {/* The note above the table says it once for all of them. */}
      {!whyNone && (
        <Line quiet>
          <span id={reasonId}>{start.refused}</span>
        </Line>
      )}
    </>
  )
}

// What the approved work of a project gives that can start another one, and what
// became of each.
export function ResultsTable({
  projectId,
  rows,
  whyNone,
}: {
  projectId: string
  rows: LinkedRow[]
  // Why nothing can start, when it is the same for all that wait.
  whyNone?: string
}) {
  return (
    <div className="@container relative flex flex-col gap-6">
      {whyNone && (
        <p id={NOTE_ID} className="note-panel text-sm">
          {whyNone}
        </p>
      )}
      <TableBox title="Results">
        {rows.length === 0 ? (
          <EmptyState
            size="inline"
            className="p-4"
            title="Nothing to start yet"
          />
        ) : (
          <DataTable
            label="Results"
            columns={["ID", "Result", "Becomes", "From", "Status", "Start"]}
            widths={widthsOf([
              "short",
              "long",
              "standard",
              "text",
              "text",
              "short",
            ])}
            keepsLast
          >
            {rows.map((row) => {
              const { result, phase, version, isGone } = row

              return (
                <DataRow key={`${phase.workbook} ${result.id}`}>
                  <DataCell label="ID">
                    <Line className="whitespace-nowrap tabular-nums">
                      {result.id}
                    </Line>
                  </DataCell>
                  <DataCell label="Result">
                    <Line typed>{result.name}</Line>
                    <Line typed quiet>
                      {result.duty}
                    </Line>
                  </DataCell>
                  <DataCell label="Becomes">
                    <Line>{routes[result.track].name}</Line>
                  </DataCell>
                  <DataCell label="From">
                    <Line>{phaseTitle(phase)}</Line>
                    {isGone ? (
                      <Line quiet>No longer in {phaseCode(phase)}</Line>
                    ) : (
                      versionName(version) && (
                        <Line quiet>{versionName(version)}</Line>
                      )
                    )}
                  </DataCell>
                  <StatusCell projectId={projectId} row={row} />
                  <DataCell label="Start">
                    <StartCell
                      projectId={projectId}
                      row={row}
                      whyNone={whyNone}
                    />
                  </DataCell>
                </DataRow>
              )
            })}
          </DataTable>
        )}
      </TableBox>
    </div>
  )
}
