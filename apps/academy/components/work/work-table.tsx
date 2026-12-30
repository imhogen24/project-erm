import { shownDay } from "@imhogen/engine/fields/shown-day"

import { LookBlock } from "@/components/look/block"
import {
  LookList,
  LookListFact,
  LookListName,
  LookListRow,
  LookListState,
} from "@/components/look/list"
import { stateLabel } from "@imhogen/ui/components/state-badge"
import { LookMark } from "@/components/look/mark"
import { StateRing } from "@/components/look/state"
import { missingOf } from "@/components/phases/phase-boxes"
import { Line } from "@/components/table-line"
import Link from "next/link"
import { phaseStateNames } from "@/lib/phase-state"
import { workKindNames, type WorkRow, type WorkState } from "@/lib/project-work"

// How far a row is, before its name: the ring of its phase, or a tick once it is done. A
// screen is done as on the page of its phase: once nothing is missing in it.
const WorkMark = ({ row: { state, progress } }: { row: WorkRow }) =>
  state.of === "phase" ? (
    <StateRing kind="phase" is={state.state} />
  ) : (
    <LookMark is={progress === "finished" ? "done" : "open"} />
  )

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
    <LookBlock title={title} count={rows.length}>
      <LookList
        label={title}
        columns={{
          name: "Work",
          state: "State",
          facts: ["Phase", "Who", "What is missing", "Due"],
        }}
        template="minmax(12rem, 2.3fr) minmax(9rem, 1.9fr) minmax(7rem, 1.25fr) 7rem 7rem 5.5rem"
        className="look-list-signs"
      >
        {rows.map((row) => {
          const { name, path, kind, task, phase, who, missing } = row

          return (
            <LookListRow
              key={row.key}
              opens={Boolean(path)}
              isQuiet={!path}
              // The words of a task are a person's own.
              name={
                <LookListName label="Work" lead={<WorkMark row={row} />}>
                  {path ? (
                    <Link
                      href={path}
                      className="look-list-title stretched-link"
                    >
                      {name}
                    </Link>
                  ) : (
                    <span className="look-list-title">{name}</span>
                  )}
                  <span>
                    {workKindNames[kind]}
                    {task && ` ${task.id}`}
                  </span>
                  {task && <Line typed>{task.minutes}</Line>}
                </LookListName>
              }
              state={
                <LookListState label="State">
                  <span>{stateText(row.state)}</span>
                </LookListState>
              }
              facts={
                <>
                  <LookListFact label="Phase">
                    <span>{phase?.title ?? "Project setup"}</span>
                    {/* The row of the sign-off says it already. */}
                    {phase && kind !== "signOff" && (
                      <span>{phaseStateNames[phase.state]}</span>
                    )}
                  </LookListFact>
                  <LookListFact label="Who">
                    <span>{who}</span>
                  </LookListFact>
                  <LookListFact label="What is missing">
                    {/* Said once: a screen nobody started has the same words as its state. */}
                    {missing && missing.state !== "notStarted" && (
                      <span
                        className={
                          missing.wrong > 0 ? "text-foreground" : undefined
                        }
                      >
                        {missingOf(missing)} missing
                      </span>
                    )}
                  </LookListFact>
                  <LookListFact label="Due" says>
                    {row.due && (
                      <span
                        className={
                          row.isLate
                            ? "whitespace-nowrap text-destructive"
                            : "whitespace-nowrap"
                        }
                      >
                        {shownDay(row.due)}
                        {row.isLate && " (late)"}
                      </span>
                    )}
                  </LookListFact>
                </>
              }
            />
          )
        })}
      </LookList>
    </LookBlock>
  )
}
