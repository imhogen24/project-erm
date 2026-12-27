"use client"

import { PlusIcon } from "@phosphor-icons/react"
import { shownDay } from "@imhogen/engine/fields/shown-day"
import { useEffect, useRef, useState } from "react"

import { EmptyState } from "@imhogen/ui/components/empty-state"
import { TableBox } from "@imhogen/ui/components/sheet-table"
import { Badge } from "@imhogen/ui/components/ui/badge"
import { Button } from "@imhogen/ui/components/ui/button"
import { FieldError } from "@imhogen/ui/components/ui/field"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@imhogen/ui/components/ui/select"
import { createMinutesAction, listMinutesAction } from "@/lib/minutes-actions"
import { NotLoaded } from "@/components/minutes/not-loaded"
import { useLoaded } from "@/components/minutes/use-loaded"
import { NOT_SAVED } from "@/components/groups/form-dialog"
import { minutesStateNames } from "@/lib/minutes/words"
import type { MinutesLine, MinutesPlace } from "@/lib/minutes/shown"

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
      className="flex min-h-12 w-full flex-wrap items-center gap-x-3 gap-y-2 px-4 py-2.5 text-left text-sm outline-none hover:bg-[var(--surface-tile-hover)] focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset"
    >
      <span className="flex min-w-0 flex-1 basis-48 flex-col [overflow-wrap:anywhere]">
        <span className="font-medium text-foreground">
          {line.title || "No title"}
        </span>
        <span className="text-muted-foreground">
          {[line.form, line.date && shownDay(line.date)]
            .filter(Boolean)
            .join(", ")}
        </span>
      </span>
      <span className="text-[var(--text-body)] tabular-nums">
        {openTasksText(line.openTasks)}
      </span>
      <Badge variant="secondary">{minutesStateNames[line.state]}</Badge>
    </button>
  )
}

// The minutes of one phase of the project, or of its setup, the newest meeting first.
export function MinutesList({
  projectId,
  behind,
  place,
  focusId,
  onPlace,
  onOpen,
}: {
  projectId: string
  behind: { workbook?: string; toolId?: string }
  // The phase that was picked. Left out, it is the one of the page behind the panel.
  place: Place | undefined
  // The minutes the person comes back from. Left out, the phase has the focus.
  focusId: string | undefined
  onPlace: (place: Place) => void
  onOpen: (minutesId: string) => void
}) {
  const { answer, reload } = useLoaded(() =>
    listMinutesAction({ projectId, behind })
  )

  const [isMaking, setIsMaking] = useState(false)
  const [message, setMessage] = useState<string>()
  const box = useRef<HTMLDivElement>(null)
  const isThere = answer?.status === "found"

  useEffect(() => {
    if (isThere) {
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

  async function make() {
    setIsMaking(true)
    setMessage(undefined)

    // A lost connection throws.
    const made = await createMinutesAction({
      projectId,
      workbook: shown.workbook,
      zone: Intl.DateTimeFormat().resolvedOptions().timeZone,
    }).catch(() => ({ status: "refused" as const, message: NOT_SAVED }))

    setIsMaking(false)

    if (made.status === "found") {
      onOpen(made.found.id)
    } else {
      setMessage(made.message)
    }
  }

  return (
    <div ref={box} className="flex min-h-0 flex-1 flex-col">
      <div className="flex shrink-0 flex-col gap-3 border-b px-4 py-4 sm:flex-row sm:items-end">
        <div className="flex min-w-0 flex-1 flex-col gap-2">
          <label htmlFor={PLACE_ID} className="text-sm font-medium">
            Phase
          </label>
          <Select
            value={shown.workbook ?? SETUP}
            onValueChange={(value) => {
              setMessage(undefined)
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
          <Button
            type="button"
            size="lg"
            className="h-12 px-6 text-base"
            disabled={isMaking}
            onClick={() => void make()}
          >
            <PlusIcon aria-hidden />
            New minutes
          </Button>
        )}
      </div>
      {message && (
        <FieldError role="alert" className="px-4 pt-4 text-sm">
          {message}
        </FieldError>
      )}
      <div className="flex min-h-0 flex-1 flex-col overflow-y-auto p-4">
        {lines.length === 0 ? (
          <EmptyState
            drawing="flange"
            title="No minutes yet"
            description={
              shown.takesNew ? "Press New minutes to write some." : undefined
            }
          />
        ) : (
          <TableBox title={shown.name}>
            <ul className="divide-y divide-foreground/20">
              {lines.map((line) => (
                <li key={line.id}>
                  <Row line={line} onOpen={() => onOpen(line.id)} />
                </li>
              ))}
            </ul>
          </TableBox>
        )}
      </div>
    </div>
  )
}
