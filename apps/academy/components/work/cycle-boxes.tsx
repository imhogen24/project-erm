import { shownDay } from "@imhogen/engine/fields/shown-day"
import Link from "next/link"

import { EmptyState } from "@imhogen/ui/components/empty-state"
import { cn } from "@imhogen/ui/lib/utils"
import {
  LookCell,
  LookEntry,
  LookGroup,
  LookLine,
  LookRows,
} from "@/components/look/rows"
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
    <LookGroup title="Cycles" count={cycles.length}>
      <LookRows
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
      >
        {cycles.map((cycle) => {
          const { number } = cycle
          const counts = cycleCounts(rows, semester, number)
          const isPicked = number === picked

          return (
            <LookEntry
              key={number}
              className={cn("look-cycle", isPicked && "look-picked")}
            >
              <LookCell part="name" label="Cycle">
                <span className="flex flex-wrap items-center gap-x-3 gap-y-1">
                  <Link
                    href={`${workPath(projectId)}${workQuery({ view: "Cycles" }, number)}`}
                    scroll={false}
                    aria-current={isPicked ? "true" : undefined}
                    className="look-entry-name stretched-link whitespace-nowrap"
                  >
                    Cycle {number}
                  </Link>
                  {number === current && (
                    <span className="status-chip">Now</span>
                  )}
                </span>
              </LookCell>
              <LookLine>
                <LookCell label="Weeks">
                  <span className="whitespace-nowrap">{cycle.weeks}</span>
                </LookCell>
                <LookCell label="Dates">
                  <span>{datesOf(cycle)}</span>
                </LookCell>
                <LookCell
                  label="Phases due"
                  showsLabel
                  className={
                    counts.phases.length === 0 ? "look-said" : undefined
                  }
                >
                  <span className="text-foreground">
                    {counts.phases.join(", ") || "-"}
                  </span>
                </LookCell>
              </LookLine>
              <LookCell part="state" label="Planned" showsLabel>
                <span>{counts.planned}</span>
              </LookCell>
              <LookCell part="state" label="Finished" showsLabel>
                <span>{counts.finished}</span>
              </LookCell>
              <LookCell
                part="state"
                label="Late"
                showsLabel
                className={counts.late > 0 ? "text-destructive" : undefined}
              >
                <span>{counts.late}</span>
              </LookCell>
            </LookEntry>
          )
        })}
      </LookRows>
    </LookGroup>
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
          <LookGroup title={title}>
            <EmptyState
              size="inline"
              className="p-4"
              title="Nothing is due in this cycle"
            />
          </LookGroup>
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
