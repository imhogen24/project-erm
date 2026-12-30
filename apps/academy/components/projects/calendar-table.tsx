import { shownDay } from "@imhogen/engine/fields/shown-day"
import type { ReactNode } from "react"

import { LookBlock } from "@/components/look/block"
import { LookDetail, LookDetails } from "@/components/look/details"
import {
  LookList,
  LookListFact,
  LookListName,
  LookListRow,
} from "@/components/look/list"
import { LookLane, LookSemesterScale } from "@/components/look/semester"
import { calendarWarnings, weeksText, withStarts } from "@/lib/project-calendar"
import type { CalendarForm } from "@/lib/project-fields"
import { placeOn, semesterOf } from "@/lib/semester"

export type CalendarPhase = { number: number; title: string; gate: string }

export type CalendarFacts = {
  defence: string
  weeks: number
  phases: CalendarPhase[]
}

const shown = (day: string) => shownDay(day || "-")

const targetsOf = ({ dates }: CalendarForm, phases: CalendarPhase[]) =>
  phases.map((phase) => ({ ...phase, target: dates[phase.number] ?? "" }))

const warningsOf = (facts: CalendarFacts, calendar: CalendarForm) =>
  calendarWarnings({
    ...facts,
    start: calendar.startDate,
    phases: targetsOf(calendar, facts.phases),
  })

// What does not fit, by what it is about. Its place is always there, also for a screen
// reader, so the first warning is read out too. Without one it takes no room.
function Warnings({ children }: { children: string[] }) {
  return (
    <div
      role="status"
      className={children.length > 0 ? "flex flex-col" : "sr-only"}
    >
      {children.map((message) => (
        <span key={message} className="look-ink-wrong look-text-small">
          {message}
        </span>
      ))}
    </div>
  )
}

// The start date, and what the project form says of the end.
export function CalendarFields({
  facts,
  calendar,
  startLabel,
  children,
}: {
  facts: CalendarFacts
  calendar: CalendarForm
  startLabel: ReactNode
  // The start date, as text or its date picker.
  children: ReactNode
}) {
  return (
    <LookBlock title="Semester">
      <LookDetails>
        <LookDetail label={startLabel}>{children}</LookDetail>
        <LookDetail label="Target Defense">
          <span>{shown(facts.defence)}</span>
        </LookDetail>
        <LookDetail label="Semester Duration (Weeks)">
          <span>{facts.weeks}</span>
        </LookDetail>
      </LookDetails>
      <div className="px-(--look-row-inset) pt-2">
        <Warnings>
          {warningsOf(facts, calendar).flatMap(({ phase, message }) =>
            phase === undefined ? [message] : []
          )}
        </Warnings>
      </div>
    </LookBlock>
  )
}

// One row for each phase of the route, each drawn where it stands in the semester. The
// weeks and the start are worked out from the target dates, as they are picked too.
export function CalendarTable({
  title = "Phases and target dates",
  facts,
  calendar,
  today,
  isQuiet,
  target,
}: {
  title?: string
  facts: CalendarFacts
  calendar: CalendarForm
  today: string
  // The one in force, under the one that is worked on.
  isQuiet?: boolean
  // The target date's picker. Left out, the date is text.
  target?: (phase: CalendarPhase, value: string) => ReactNode
}) {
  const rows = withStarts(calendar.startDate, targetsOf(calendar, facts.phases))
  const warnings = warningsOf(facts, calendar)

  const semester = semesterOf({
    start: calendar.startDate,
    weeks: facts.weeks,
    defence: facts.defence,
    targets: rows.map((row) => row.target),
  })

  const isTodayOn =
    semester !== undefined && placeOn(semester, today) !== undefined

  return (
    <LookBlock
      title={title}
      isQuiet={isQuiet}
      foot={
        semester && (
          <div className="look-lane-key">
            <span>Defence</span>
            {isTodayOn && <span data-line="today">Today</span>}
          </div>
        )
      }
    >
      <LookList
        hasHead
        label={title}
        columns={{
          name: "Phase",
          facts: ["Weeks", "Start", "Target date", "Gate"],
        }}
        heads={{ Weeks: semester && <LookSemesterScale semester={semester} /> }}
        template={`14rem minmax(0, 1fr) 6rem ${target ? "11rem" : "9rem"} 3rem`}
        className="look-calendar"
      >
        {rows.map((row) => {
          const about = warnings.flatMap(({ phase, message }) =>
            phase === row.number ? [message] : []
          )

          return (
            <LookListRow
              key={row.number}
              name={
                <LookListName label="Phase">
                  <span className="look-list-title">{row.title}</span>
                </LookListName>
              }
              facts={
                <>
                  <LookListFact label="Weeks" className="look-lane-fact">
                    <LookLane
                      semester={semester}
                      start={row.start}
                      target={row.target}
                      defence={facts.defence}
                      today={today}
                      isWrong={about.length > 0}
                    >
                      {weeksText({
                        ...row,
                        calendarStart: calendar.startDate,
                      }) ?? "-"}
                    </LookLane>
                  </LookListFact>
                  <LookListFact label="Start" says>
                    <span className="whitespace-nowrap">
                      {shown(row.start)}
                    </span>
                  </LookListFact>
                  <LookListFact
                    label="Target date"
                    says
                    className="look-target"
                  >
                    {target ? (
                      target(row, row.target)
                    ) : (
                      <span className="look-ink-full whitespace-nowrap">
                        {shown(row.target)}
                      </span>
                    )}
                    <Warnings>{about}</Warnings>
                  </LookListFact>
                  <LookListFact label="Gate" says>
                    <span className="whitespace-nowrap">{row.gate}</span>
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
