import { shownDay } from "@imhogen/engine/fields/shown-day"
import Link from "next/link"

import { cn } from "@imhogen/ui/lib/utils"
import { LookBlock, LookNothing } from "@/components/look/block"
import {
  LookList,
  LookListFact,
  LookListName,
  LookListRow,
} from "@/components/look/list"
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
    <LookBlock title="Cycles" count={cycles.length}>
      <LookList
        label="Cycles"
        columns={{
          name: "Cycle",
          facts: [
            "Weeks",
            "Dates",
            "Phases due",
            "Planned",
            "Finished",
            "Late",
          ],
        }}
        hasHead
        template="minmax(8rem, 1fr) minmax(0, 1fr) minmax(0, 2fr) minmax(0, 1fr) 4.5rem 4.5rem 3rem"
      >
        {cycles.map((cycle) => {
          const { number } = cycle
          const counts = cycleCounts(rows, semester, number)
          const isPicked = number === picked

          return (
            <LookListRow
              key={number}
              opens
              className={cn(isPicked && "look-picked")}
              name={
                <LookListName label="Cycle">
                  <span className="flex flex-wrap items-center gap-x-3 gap-y-1">
                    <Link
                      href={`${workPath(projectId)}${workQuery({ view: "Cycles" }, number)}`}
                      scroll={false}
                      aria-current={isPicked ? "true" : undefined}
                      className="look-list-title stretched-link whitespace-nowrap"
                    >
                      Cycle {number}
                    </Link>
                    {number === current && (
                      <span className="status-chip">Now</span>
                    )}
                  </span>
                </LookListName>
              }
              facts={
                <>
                  <LookListFact label="Weeks">
                    <span className="whitespace-nowrap">{cycle.weeks}</span>
                  </LookListFact>
                  <LookListFact label="Dates">
                    <span>{datesOf(cycle)}</span>
                  </LookListFact>
                  <LookListFact label="Phases due" says>
                    {counts.phases.length > 0 && (
                      <span className="text-foreground">
                        {counts.phases.join(", ")}
                      </span>
                    )}
                  </LookListFact>
                  <LookListFact label="Planned" says className="tabular-nums">
                    <span>{counts.planned}</span>
                  </LookListFact>
                  <LookListFact label="Finished" says className="tabular-nums">
                    <span>{counts.finished}</span>
                  </LookListFact>
                  <LookListFact label="Late" says className="tabular-nums">
                    <span
                      className={
                        counts.late > 0 ? "text-destructive" : undefined
                      }
                    >
                      {counts.late}
                    </span>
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
          <LookBlock title={title}>
            <LookNothing title="Nothing is due in this cycle" />
          </LookBlock>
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
