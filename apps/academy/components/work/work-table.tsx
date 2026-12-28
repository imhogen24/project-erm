import { shownDay } from "@imhogen/engine/fields/shown-day"

import {
  DataCell,
  DataRow,
  DataTable,
  TableBox,
} from "@imhogen/ui/components/sheet-table"
import { StateBadge } from "@imhogen/ui/components/state-badge"
import { widthsOf } from "@imhogen/ui/lib/column-widths"
import { missingOf } from "@/components/phases/phase-boxes"
import { PhaseChip } from "@/components/phases/phase-chip"
import { Line, LineLink } from "@/components/table-line"
import { phaseStateNames } from "@/lib/phase-state"
import { workKindNames, type WorkRow, type WorkState } from "@/lib/project-work"

function StateMark({ state }: { state: WorkState }) {
  if (state.of === "phase") {
    return <PhaseChip state={state.state} />
  }

  if (state.of === "screen") {
    return <StateBadge state={state.state} />
  }

  return (
    <span
      data-open={state.status !== "Resolved"}
      className="status-chip w-fit whitespace-nowrap"
    >
      {state.status}
    </span>
  )
}

function WorkName({ row: { name, path, kind, task } }: { row: WorkRow }) {
  // The words of a task are a person's own.
  const isTyped = kind === "task"

  return (
    <>
      {path ? (
        <LineLink typed={isTyped} href={path}>
          {name}
        </LineLink>
      ) : (
        <Line typed={isTyped}>{name}</Line>
      )}
      <Line quiet>
        {workKindNames[kind]}
        {task && ` ${task.id}`}
      </Line>
      {task && (
        <Line quiet typed>
          {task.minutes}
        </Line>
      )}
    </>
  )
}

// Rows of work, the same in the list and in a cycle. Each leads to where it is done.
export function WorkTable({
  title,
  rows,
}: {
  title: string
  rows: readonly WorkRow[]
}) {
  return (
    <TableBox title={title}>
      <DataTable
        label={title}
        columns={[
          "SN",
          "Work",
          "Phase",
          "Who",
          "State",
          "What is missing",
          "Due",
        ]}
        widths={widthsOf([
          "serial",
          "long",
          "text",
          "standard",
          "short",
          "short",
          "short",
        ])}
        keepsLast
      >
        {rows.map((row, index) => (
          <DataRow key={row.key}>
            <DataCell label="SN">
              <span className="tabular-nums">{index + 1}</span>
            </DataCell>
            {/* Typed task names break anywhere, so the column keeps a least width. */}
            <DataCell label="Work" className="@xl:min-w-56">
              <WorkName row={row} />
            </DataCell>
            <DataCell label="Phase">
              <Line>{row.phase?.title ?? "Project setup"}</Line>
              {row.phase && (
                <Line quiet>{phaseStateNames[row.phase.state]}</Line>
              )}
            </DataCell>
            {/* A person's name with their roles keeps to two lines. */}
            <DataCell label="Who" className="@xl:min-w-36">
              <Line>{row.who}</Line>
            </DataCell>
            <DataCell label="State">
              <span className="flex">
                <StateMark state={row.state} />
              </span>
            </DataCell>
            <DataCell label="What is missing">
              <Line>{row.missing ? missingOf(row.missing) : "-"}</Line>
            </DataCell>
            <DataCell label="Due">
              <Line
                className={
                  row.isLate
                    ? "whitespace-nowrap text-destructive"
                    : "whitespace-nowrap"
                }
              >
                {shownDay(row.due ?? "-")}
                {row.isLate && <span className="sr-only"> (late)</span>}
              </Line>
            </DataCell>
          </DataRow>
        ))}
      </DataTable>
    </TableBox>
  )
}
