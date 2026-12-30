import type { CSSProperties, ReactNode } from "react"

import { cn } from "@imhogen/ui/lib/utils"
import { placeOn, spanOn, weeksOn, type Semester } from "@/lib/semester"

const percent = (part: number) => `${(part * 100).toFixed(3)}%`

// The scale over the lanes: its weeks by number, and the defence.
export function LookSemesterScale({ semester }: { semester: Semester }) {
  return (
    <span aria-hidden className="look-lane-scale">
      {weeksOn(semester).map(
        ({ number, at, isNamed }) =>
          isNamed && (
            <span key={number} style={{ left: percent(at) }}>
              {number === 1 ? "Week 1" : number}
            </span>
          )
      )}
    </span>
  )
}

// One phase on the semester: a bar from its start to its target date, on the same scale of
// weeks as every other phase. The defence is the one line with light. Its weeks stand
// beside it in words, so nothing is said by the picture alone.
export function LookLane({
  semester,
  start,
  target,
  defence,
  today,
  isWrong = false,
  children,
}: {
  semester?: Semester
  start: string
  target: string
  defence: string
  today?: string
  // One that does not fit.
  isWrong?: boolean
  children: ReactNode
}) {
  const span = semester && spanOn(semester, { start, target })
  const end = semester && placeOn(semester, defence)
  const now = semester && today ? placeOn(semester, today) : undefined

  // Where there is more room beside the bar.
  const isBefore = span !== undefined && span.from > 1 - span.to

  // SAFETY: custom properties, as in LookList.
  const style = (span && {
    "--from": percent(span.from),
    "--to": percent(span.to),
  }) as CSSProperties | undefined

  return (
    <span style={style} className="look-lane">
      <span aria-hidden className="look-lane-track">
        {semester &&
          weeksOn(semester).map(({ number, at, isNamed }) => (
            <span
              key={number}
              data-named={isNamed}
              style={{ left: percent(at) }}
              className="look-lane-week"
            />
          ))}
        {now !== undefined && (
          <span style={{ left: percent(now) }} className="look-lane-today" />
        )}
        {end !== undefined && (
          <span style={{ left: percent(end) }} className="look-lane-defence" />
        )}
        {span && <span data-wrong={isWrong} className="look-lane-bar" />}
      </span>
      <span
        className={cn("look-lane-words", isBefore && "is-before")}
        data-placed={span !== undefined}
      >
        {children}
      </span>
    </span>
  )
}
