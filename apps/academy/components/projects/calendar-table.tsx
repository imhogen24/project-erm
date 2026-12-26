import { shownDay } from "@imhogen/engine/fields/shown-day"
import type { ReactNode } from "react"

import {
  DataCell,
  DataRow,
  DataTable,
  FieldGrid,
  FieldItem,
  TableBox,
} from "@imhogen/ui/components/sheet-table"
import { widthsOf } from "@imhogen/ui/lib/column-widths"
import { calendarWarnings, weeksText, withStarts } from "@/lib/project-calendar"
import type { CalendarForm } from "@/lib/project-fields"

export type CalendarPhase = { number: number; title: string; gate: string }

export type CalendarFacts = {
  defence: string
  weeks: number
  phases: CalendarPhase[]
}

const shown = (day: string) => shownDay(day || "-")

const targetsOf = ({ dates }: CalendarForm, phases: CalendarPhase[]) =>
  phases.map((phase) => ({ ...phase, target: dates[phase.number] ?? "" }))

// The start date, and what the project form says of the end.
export function CalendarFields({
  facts,
  startLabel,
  children,
}: {
  facts: CalendarFacts
  startLabel: ReactNode
  // The start date, as text or its date picker.
  children: ReactNode
}) {
  return (
    <TableBox title="Semester">
      <FieldGrid>
        <FieldItem label={startLabel}>{children}</FieldItem>
        <FieldItem label="Target Defense">
          <span>{shown(facts.defence)}</span>
        </FieldItem>
        <FieldItem label="Semester Duration (Weeks)">
          <span>{facts.weeks}</span>
        </FieldItem>
      </FieldGrid>
    </TableBox>
  )
}

// What does not fit. The leader may propose the calendar all the same.
export function CalendarWarnings({
  facts,
  calendar,
}: {
  facts: CalendarFacts
  calendar: CalendarForm
}) {
  const warnings = calendarWarnings({
    ...facts,
    start: calendar.startDate,
    phases: targetsOf(calendar, facts.phases),
  })

  return (
    <div
      role="status"
      className={warnings.length === 0 ? "sr-only" : undefined}
    >
      {warnings.length > 0 && (
        <ul
          data-tone="error"
          className="note-panel flex flex-col gap-1 text-sm"
        >
          {warnings.map((warning) => (
            <li key={warning}>{warning}</li>
          ))}
        </ul>
      )}
    </div>
  )
}

// One row for each phase of the route. The weeks and the start are worked out
// from the target dates, as they are picked too.
export function CalendarTable({
  title = "Phases and target dates",
  facts,
  calendar,
  target,
}: {
  title?: string
  facts: CalendarFacts
  calendar: CalendarForm
  // The target date's picker. Left out, the date is text.
  target?: (phase: CalendarPhase, value: string) => ReactNode
}) {
  const rows = withStarts(calendar.startDate, targetsOf(calendar, facts.phases))

  return (
    <TableBox title={title}>
      <DataTable
        label={title}
        columns={["Phase", "Weeks", "Start", "Target date", "Gate"]}
        widths={widthsOf([
          "text",
          "short",
          "short",
          target ? "date" : "short",
          "short",
        ])}
      >
        {rows.map((row) => (
          <DataRow key={row.number}>
            <DataCell label="Phase">
              <span>{row.title}</span>
            </DataCell>
            <DataCell label="Weeks">
              <span className="whitespace-nowrap">
                {weeksText({ ...row, calendarStart: calendar.startDate }) ??
                  "-"}
              </span>
            </DataCell>
            <DataCell label="Start">
              <span className="whitespace-nowrap">{shown(row.start)}</span>
            </DataCell>
            <DataCell label="Target date">
              {target ? (
                target(row, row.target)
              ) : (
                <span className="whitespace-nowrap">{shown(row.target)}</span>
              )}
            </DataCell>
            <DataCell label="Gate">
              <span className="whitespace-nowrap">{row.gate}</span>
            </DataCell>
          </DataRow>
        ))}
      </DataTable>
    </TableBox>
  )
}
