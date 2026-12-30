import { shownDay } from "@imhogen/engine/fields/shown-day"

import {
  LookCell,
  LookEntry,
  LookGroup,
  LookRows,
} from "@/components/look/rows"
import { stateLabel } from "@imhogen/ui/components/state-badge"
import { cn } from "@imhogen/ui/lib/utils"
import { LookMark } from "@/components/look/mark"
import { PhaseRing } from "@/components/look/phase-ring"
import { missingOf } from "@/components/phases/phase-boxes"
import { Line } from "@/components/table-line"
import Link from "next/link"
import { phaseStateNames } from "@/lib/phase-state"
import { workKindNames, type WorkRow, type WorkState } from "@/lib/project-work"

const DONE_STATES = ["submitted", "approved", "locked"]

// How far a row is, before its name: the ring of its phase, or a tick once it is done.
function WorkMark({ row: { state } }: { row: WorkRow }) {
  if (state.of === "phase") {
    return <PhaseRing state={state.state} />
  }

  const isDone =
    state.of === "screen"
      ? DONE_STATES.includes(state.state)
      : state.status === "Resolved"

  return <LookMark is={isDone ? "done" : "open"} />
}

const stateText = (state: WorkState) =>
  state.of === "phase"
    ? phaseStateNames[state.state]
    : state.of === "screen"
      ? stateLabel(state.state)
      : state.status

// Rows of work, the same in the list and in a cycle. Each leads to where it is done, from
// anywhere on it, and one that has not opened is no link.
export function WorkTable({
  title,
  rows,
}: {
  title: string
  rows: readonly WorkRow[]
}) {
  return (
    <LookGroup title={title} count={rows.length}>
      <LookRows
        label={title}
        columns={["Work", "Phase", "Who", "State", "What is missing", "Due"]}
        className="look-works"
      >
        {rows.map((row) => {
          const { name, path, kind, task, phase, who, missing } = row
          const missingText = missing ? missingOf(missing) : "-"

          return (
            <LookEntry
              key={row.key}
              mark={<WorkMark row={row} />}
              isQuiet={!path}
              className="look-work"
            >
              {/* The words of a task are a person's own. */}
              <LookCell part="name" label="Work">
                {path ? (
                  <Link href={path} className="look-entry-name stretched-link">
                    {name}
                  </Link>
                ) : (
                  <span className="look-entry-name">{name}</span>
                )}
                <span className="block">
                  {workKindNames[kind]}
                  {task && ` ${task.id}`}
                </span>
                {task && (
                  <Line typed className="block">
                    {task.minutes}
                  </Line>
                )}
              </LookCell>
              <LookCell
                label="Phase"
                className={cn(
                  "look-work-phase",
                  // The row of the sign-off says it already.
                  kind === "signOff" && "look-said"
                )}
              >
                <span>{phase?.title ?? "Project setup"}</span>
                {phase && (
                  <span className="look-work-phase-state">
                    {phaseStateNames[phase.state]}
                  </span>
                )}
              </LookCell>
              <LookCell label="Who" className="look-work-who">
                <span>{who}</span>
              </LookCell>
              <LookCell part="state" label="State">
                <span>{stateText(row.state)}</span>
              </LookCell>
              <LookCell
                label="What is missing"
                className={cn(
                  "look-work-missing",
                  (!missing ||
                    missing.state === "notStarted" ||
                    missing.wrong === 0) &&
                    "look-said"
                )}
              >
                <span className="text-foreground">{missingText}</span>
              </LookCell>
              <LookCell
                label="Due"
                className={cn("look-work-due", !row.due && "look-said")}
              >
                <span
                  className={cn(
                    "whitespace-nowrap",
                    row.isLate && "text-destructive"
                  )}
                >
                  {shownDay(row.due ?? "-")}
                  {row.isLate && " (late)"}
                </span>
              </LookCell>
            </LookEntry>
          )
        })}
      </LookRows>
    </LookGroup>
  )
}
