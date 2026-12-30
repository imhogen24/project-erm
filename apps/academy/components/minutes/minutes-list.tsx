"use client"

import { shownDay } from "@imhogen/engine/fields/shown-day"
import { useEffect, useRef } from "react"

import { EmptyState } from "@imhogen/ui/components/empty-state"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@imhogen/ui/components/ui/select"
import { listMinutesAction } from "@/lib/minutes-actions"
import { LookBlock } from "@/components/look/block"
import { MinutesRing } from "@/components/minutes/minutes-ring"
import { NewMinutes } from "@/components/minutes/new-minutes"
import { NotLoaded } from "@/components/minutes/not-loaded"
import { useLoaded } from "@/components/minutes/use-loaded"
import { minutesStateNames } from "@/lib/minutes/words"
import type { Behind, MinutesLine, MinutesPlace } from "@/lib/minutes/shown"

export type Place = MinutesPlace["workbook"]

// Project setup has no workbook, and a list's option needs a value.
const SETUP = "setup"

export const PLACE_ID = "minutes-place"

const openTasksText = (count: number) =>
  count === 1 ? "1 open task" : `${count} open tasks`

function Row({ line, onOpen }: { line: MinutesLine; onOpen: () => void }) {
  return (
    <button
      type="button"
      data-minutes={line.id}
      onClick={onOpen}
      className="look-pick flex-wrap"
    >
      <MinutesRing state={line.state} />
      <span className="flex min-w-0 flex-1 basis-48 flex-col [overflow-wrap:anywhere]">
        <span className="look-pick-name">{line.title || "No title"}</span>
        <span>
          {[line.form, line.date && shownDay(line.date)]
            .filter(Boolean)
            .join(", ")}
        </span>
      </span>
      <span className="look-pick-end">
        <span className={line.openTasks > 0 ? "text-foreground" : undefined}>
          {openTasksText(line.openTasks)}
        </span>
        <span className="status-chip">{minutesStateNames[line.state]}</span>
      </span>
    </button>
  )
}

// The minutes of one phase of the project, or of its setup, the newest meeting first.
export function MinutesList({
  projectId,
  behind,
  place,
  focusId,
  takesFocus,
  onPlace,
  onOpen,
}: {
  projectId: string
  behind: Behind
  // The phase that was picked. Left out, it is the one of the page behind the panel.
  place: Place | undefined
  // The minutes the person comes back from. Left out, the phase has the focus.
  focusId: string | undefined
  // Not when the view was just picked beside it.
  takesFocus: boolean
  onPlace: (place: Place) => void
  onOpen: (minutesId: string) => void
}) {
  const { answer, reload } = useLoaded(() =>
    listMinutesAction({ projectId, behind })
  )

  const box = useRef<HTMLDivElement>(null)
  const isThere = answer?.status === "found"

  useEffect(() => {
    if (isThere && takesFocus) {
      const row = box.current?.querySelector<HTMLElement>(
        `[data-minutes="${focusId}"]`
      )

      ;(row ?? document.getElementById(PLACE_ID))?.focus()
    }
    // Only once, as the list shows.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isThere])

  if (answer?.status !== "found") {
    return <NotLoaded message={answer?.message} onAgain={reload} />
  }

  const { places, startsOn, minutes } = answer.found
  const isPlace = places.some(({ workbook }) => workbook === place)
  const wanted = place !== undefined && isPlace ? place : startsOn
  const shown = places.find(({ workbook }) => workbook === wanted) ?? places[0]!
  const lines = minutes.filter(({ workbook }) => workbook === shown.workbook)

  return (
    <div ref={box} className="flex min-h-0 flex-1 flex-col">
      <div className="look-drawer-tools">
        <div className="flex min-w-0 flex-1 basis-60 items-center gap-3">
          <label
            htmlFor={PLACE_ID}
            className="shrink-0 text-[0.8125rem] text-muted-foreground"
          >
            Phase
          </label>
          <Select
            value={shown.workbook ?? SETUP}
            onValueChange={(value) => {
              onPlace(
                places.find(({ workbook }) => workbook === value)?.workbook ??
                  null
              )
            }}
          >
            <SelectTrigger id={PLACE_ID}>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {places.map(({ workbook, name }) => (
                <SelectItem key={name} value={workbook ?? SETUP}>
                  {name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        {shown.takesNew && (
          <NewMinutes projectId={projectId} place={shown} onOpen={onOpen} />
        )}
      </div>
      <div className="look-drawer-body">
        {lines.length === 0 ? (
          <EmptyState
            drawing="flange"
            title="No minutes yet"
            description={
              shown.takesNew ? "Press New minutes to write some." : undefined
            }
          />
        ) : (
          <LookBlock title={shown.name} count={lines.length}>
            <ul>
              {lines.map((line) => (
                <li key={line.id}>
                  <Row line={line} onOpen={() => onOpen(line.id)} />
                </li>
              ))}
            </ul>
          </LookBlock>
        )}
      </div>
    </div>
  )
}
