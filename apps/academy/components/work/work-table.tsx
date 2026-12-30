import { shownDay } from "@imhogen/engine/fields/shown-day"

import { LookBlock } from "@/components/look/block"
import {
  LookList,
  LookListFact,
  LookListName,
  LookListRow,
  LookListState,
} from "@/components/look/list"
import { LookState, RingSign } from "@/components/look/state"
import { missingOf } from "@/components/phases/phase-boxes"
import { Line } from "@/components/table-line"
import Link from "next/link"
import { shownStateOf } from "@/lib/states"
import { workKindNames, type WorkRow } from "@/lib/project-work"

// How far a row is, once for its ring and its word.
const shownOf = ({ state }: WorkRow) =>
  state.of === "task"
    ? shownStateOf("task", state.status)
    : state.of === "phase"
      ? shownStateOf("phase", state.state)
      : shownStateOf("screen", state.state)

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
          const { ring, word } = shownOf(row)

          return (
            <LookListRow
              key={row.key}
              opens={Boolean(path)}
              isQuiet={!path}
              // The words of a task are a person's own.
              name={
                <LookListName label="Work" lead={<RingSign ring={ring} />}>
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
                  <span>{word}</span>
                </LookListState>
              }
              facts={
                <>
                  <LookListFact label="Phase">
                    <span>{phase?.title ?? "Project setup"}</span>
                    {/* The row of the sign-off says it already. */}
                    {phase && kind !== "signOff" && (
                      <LookState kind="phase" is={phase.state} />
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
                          missing.wrong > 0 ? "look-ink-full" : undefined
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
                            ? "look-ink-wrong whitespace-nowrap"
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
