import Link from "next/link"

import { EmptyState } from "@imhogen/ui/components/empty-state"
import { Button } from "@imhogen/ui/components/ui/button"
import { LookBlock } from "@/components/look/block"
import {
  LookList,
  LookListAction,
  LookListFact,
  LookListName,
  LookListRow,
  LookListState,
} from "@/components/look/list"
import { LookRing } from "@/components/look/ring"
import { StateChip } from "@/components/projects/state-chip"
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
    <LookListState label="Status" isLong>
      <span className="flex flex-wrap items-center gap-2">
        <LookRing
          part={status === "finished" ? 1 : status === "started" ? 0.4 : 0}
        />
        <span className="text-(--text-body)">{statusNames[status]}</span>
        {/* A finished project says so by its result, and not a second time. */}
        {linked && status !== "finished" && <StateChip state={linked.state} />}
      </span>
      {linked && (
        <span className="[overflow-wrap:anywhere]">
          {mayOpen ? (
            <Link
              href={projectPath(linked.projectId)}
              className="text-foreground underline decoration-(--look-line-strong) underline-offset-4"
            >
              {linked.title}
            </Link>
          ) : (
            linked.title
          )}{" "}
          <span className="whitespace-nowrap tabular-nums">{linked.code}</span>
        </span>
      )}
      {sentBack &&
        (sentBack.refused ? (
          <span>{sentBack.refused}</span>
        ) : (
          <Link
            href={finishedMachinePath(projectId, result.id)}
            aria-label={`Size and parts list of ${result.id} ${result.name}`}
            className="text-foreground underline decoration-(--look-line-strong) underline-offset-4"
          >
            Size and parts list
          </Link>
        ))}
    </LookListState>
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
    return null
  }

  const name = `Start ${result.id} ${result.name}`

  if (!start.refused) {
    return (
      <Button asChild variant="secondary">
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
        variant="secondary"
        disabled
        aria-label={name}
        aria-describedby={whyNone ? NOTE_ID : reasonId}
      >
        Start
      </Button>
      {/* The note above the table says it once for all of them. */}
      {!whyNone && (
        <span id={reasonId} className="@4xl:max-w-44">
          {start.refused}
        </span>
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
    <>
      {whyNone && (
        <p id={NOTE_ID} className="note-panel text-sm">
          {whyNone}
        </p>
      )}
      <LookBlock title="Results" count={rows.length || undefined}>
        {rows.length === 0 ? (
          <EmptyState title="Nothing to start yet" />
        ) : (
          <LookList
            label="Results"
            columns={{
              name: "Result",
              state: "Status",
              facts: ["Becomes", "From"],
              action: "Start",
            }}
            template="minmax(0, 1.4fr) minmax(0, 0.8fr) minmax(0, 1fr) minmax(0, 1.2fr) max-content"
          >
            {rows.map((row) => {
              const { result, phase, version, isGone } = row

              return (
                <LookListRow
                  key={`${phase.workbook} ${result.id}`}
                  name={
                    <LookListName label="Result">
                      <span className="look-list-title">{result.name}</span>
                      <span className="[overflow-wrap:anywhere]">
                        <span className="whitespace-nowrap tabular-nums">
                          {result.id}
                        </span>
                        {result.duty && <> {result.duty}</>}
                      </span>
                    </LookListName>
                  }
                  state={<StatusCell projectId={projectId} row={row} />}
                  facts={
                    <>
                      <LookListFact label="Becomes" says>
                        {routes[result.track].name}
                      </LookListFact>
                      <LookListFact label="From" says>
                        <span>{phaseTitle(phase)}</span>
                        {isGone ? (
                          <span className="text-muted-foreground">
                            No longer in {phaseCode(phase)}
                          </span>
                        ) : (
                          versionName(version) && (
                            <span className="text-muted-foreground">
                              {versionName(version)}
                            </span>
                          )
                        )}
                      </LookListFact>
                    </>
                  }
                  action={
                    <LookListAction label="Start">
                      {row.start && (
                        <StartCell
                          projectId={projectId}
                          row={row}
                          whyNone={whyNone}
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
    </>
  )
}
