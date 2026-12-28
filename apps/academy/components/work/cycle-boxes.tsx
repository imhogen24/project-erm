import { shownDay } from "@imhogen/engine/fields/shown-day"
import Link from "next/link"

import { EmptyState } from "@imhogen/ui/components/empty-state"
import {
  DataCell,
  DataRow,
  DataTable,
  TableBox,
} from "@imhogen/ui/components/sheet-table"
import { widthsOf } from "@imhogen/ui/lib/column-widths"
import { Line } from "@/components/table-line"
import { IntoView } from "@/components/work/into-view"
import { WorkTable } from "@/components/work/work-table"
import { workPath } from "@/lib/project-paths"
import {
  cycleCounts,
  leftFromEarlier,
  startedEarly,
  workDueIn,
  type WorkRow,
} from "@/lib/project-work"
import { workQuery } from "@/lib/work-choices"
import { cycleOf, cyclesOf, type Cycle, type Semester } from "@/lib/work-cycles"

const datesOf = ({ from, to }: Cycle) => `${shownDay(from)} to ${shownDay(to)}`

function CyclesTable({
  projectId,
  rows,
  semester,
  cycles,
  current,
  picked,
}: {
  projectId: string
  rows: readonly WorkRow[]
  semester: Semester
  cycles: readonly Cycle[]
  current: number
  picked: number
}) {
  return (
    <TableBox title="Cycles">
      <DataTable
        label="Cycles"
        columns={[
          "Cycle",
          "Weeks",
          "Dates",
          "Phases due",
          "Planned",
          "Finished",
          "Late",
        ]}
        widths={widthsOf([
          "standard",
          "short",
          "long",
          "standard",
          "short",
          "short",
          "short",
        ])}
      >
        {cycles.map((cycle) => {
          const { number } = cycle
          const counts = cycleCounts(rows, semester, number)

          return (
            <DataRow
              key={number}
              className={
                number === picked ? "bg-[var(--surface-chosen)]" : undefined
              }
            >
              <DataCell label="Cycle">
                <span className="flex flex-wrap items-center gap-x-3 gap-y-1">
                  <Link
                    href={`${workPath(projectId)}${workQuery({ view: "Cycles" }, number)}`}
                    scroll={false}
                    aria-current={number === picked ? "true" : undefined}
                    className="whitespace-nowrap underline-offset-4 hover:underline"
                  >
                    Cycle {number}
                  </Link>
                  {number === current && (
                    <span className="status-chip">Now</span>
                  )}
                </span>
              </DataCell>
              <DataCell label="Weeks">
                <Line className="whitespace-nowrap">{cycle.weeks}</Line>
              </DataCell>
              <DataCell label="Dates">
                <Line>{datesOf(cycle)}</Line>
              </DataCell>
              <DataCell label="Phases due">
                {counts.phases.length === 0 ? (
                  <Line>-</Line>
                ) : (
                  counts.phases.map((phase) => (
                    <Line key={phase} className="whitespace-nowrap">
                      {phase}
                    </Line>
                  ))
                )}
              </DataCell>
              <DataCell label="Planned">
                <span className="tabular-nums">{counts.planned}</span>
              </DataCell>
              <DataCell label="Finished">
                <span className="tabular-nums">{counts.finished}</span>
              </DataCell>
              <DataCell label="Late">
                <span
                  className={
                    counts.late > 0
                      ? "text-destructive tabular-nums"
                      : "tabular-nums"
                  }
                >
                  {counts.late}
                </span>
              </DataCell>
            </DataRow>
          )
        })}
      </DataTable>
    </TableBox>
  )
}

// The semester in cycles of two weeks, then the work of the picked one. While that is
// the current one, also what is left from before and what was started early.
export function CycleBoxes({
  projectId,
  rows,
  semester,
  today,
  asked,
}: {
  projectId: string
  rows: readonly WorkRow[]
  semester: Semester
  today: string
  // The cycle in the address, which may be any text.
  asked?: string
}) {
  const cycles = cyclesOf(semester)
  const current = cycleOf(semester, today)

  const picked =
    cycles.find(({ number }) => String(number) === asked) ??
    cycles[current - 1]!

  const title = `Cycle ${picked.number}, ${datesOf(picked)}`
  const due = workDueIn(rows, semester, picked.number)
  const isNow = picked.number === current
  const left = isNow ? leftFromEarlier(rows, semester, current) : []
  const early = isNow ? startedEarly(rows, semester, current) : []

  return (
    <>
      <CyclesTable
        projectId={projectId}
        rows={rows}
        semester={semester}
        cycles={cycles}
        current={current}
        picked={picked.number}
      />
      <IntoView of={picked.number}>
        {due.length === 0 ? (
          <TableBox title={title}>
            <EmptyState
              size="inline"
              className="p-4"
              title="Nothing is due in this cycle"
            />
          </TableBox>
        ) : (
          <WorkTable title={title} rows={due} />
        )}
      </IntoView>
      {left.length > 0 && (
        <WorkTable title="Left from earlier cycles" rows={left} />
      )}
      {early.length > 0 && (
        <WorkTable title="Started, due later" rows={early} />
      )}
    </>
  )
}
