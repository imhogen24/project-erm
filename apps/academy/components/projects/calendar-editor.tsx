"use client"

import { useState } from "react"

import { DatePicker } from "@imhogen/ui/components/date-picker"
import { LeaveGuard } from "@imhogen/ui/components/leave-guard"
import { Button } from "@imhogen/ui/components/ui/button"
import { FieldError } from "@imhogen/ui/components/ui/field"
import { NOT_SAVED } from "@/components/groups/form-dialog"
import { LookDock } from "@/components/look/dock"
import { useShownSave } from "@/components/portfolio/use-shown-save"
import {
  CalendarFields,
  CalendarTable,
  type CalendarFacts,
} from "@/components/projects/calendar-table"
import {
  saveCalendarAction,
  proposeCalendarAction,
} from "@/lib/project-actions"
import { dateErrors, proposedDates } from "@/lib/project-calendar"
import type { CalendarForm } from "@/lib/project-fields"
import type { SaveResult } from "@/lib/run-change"

type Seen = { calendarId: string; revision: number }

const keyOf = (seen?: Seen) =>
  seen ? `${seen.calendarId}-${seen.revision}` : "none"

const START_ID = "start-date"

const targetId = (number: number) => `target-P${number}`

const sameDates = (one: CalendarForm, other: CalendarForm, numbers: number[]) =>
  one.startDate === other.startDate &&
  numbers.every(
    (number) => (one.dates[number] ?? "") === (other.dates[number] ?? "")
  )

function spread(startDate: string, { defence, phases }: CalendarFacts) {
  const dates = proposedDates({
    start: startDate,
    defence,
    phases: phases.length,
  })

  return Object.fromEntries(
    phases.map(({ number }, index) => [number, dates[index] ?? ""])
  )
}

// The calendar while the leader works on it. Nothing is saved until they press
// a button, so leaving with unsaved dates asks first.
export function CalendarEditor({
  projectId,
  facts,
  saved,
  seen,
  today,
}: {
  projectId: string
  facts: CalendarFacts
  today: string
  // As the server holds it, empty for a project with none.
  saved: CalendarForm
  seen?: Seen
}) {
  const numbers = facts.phases.map(({ number }) => number)
  const [held, setHeld] = useState({ saved, seen })
  const [form, setForm] = useState(saved)
  const [errors, setErrors] = useState<Record<string, string | undefined>>({})
  const [message, setMessage] = useState<string>()
  const [refused, setRefused] = useState<string>()
  const [busy, setBusy] = useState<"saving" | "proposing">()
  const shown = useShownSave()

  // Our own save: what was sent, and the calendar it was sent on. Until the
  // page has the saved one, a second save would be refused as out of date.
  const [sent, setSent] = useState<{ on: string; form: CalendarForm }>()

  const isSettling = sent !== undefined && sent.on === keyOf(held.seen)

  // The page was read again, as after a save. What was typed since stays. After
  // someone else's change it is still saved against the calendar it was typed
  // on, and refused.
  if (keyOf(held.seen) !== keyOf(seen)) {
    const before = isSettling ? sent.form : held.saved
    const isTyped = !sameDates(form, before, numbers)

    if (isSettling || !isTyped || sameDates(form, saved, numbers)) {
      setHeld({ saved, seen })
    }

    if (!isTyped) {
      setForm(saved)
    }
  }

  const isDirty = !sameDates(form, isSettling ? sent.form : held.saved, numbers)

  const isBusy = busy !== undefined || isSettling

  function change(next: CalendarForm) {
    setMessage(undefined)
    setForm(next)

    // What is still wrong stays marked. A date that is right now, also because
    // the one before it moved, is not; and nothing new is marked while typing.
    const wrong = dateErrors(next, { defence: facts.defence, numbers })

    setErrors(
      Object.fromEntries(
        wrong.flatMap(({ field, message: text }) =>
          errors[field] ? [[field, text]] : []
        )
      )
    )
  }

  function pickStart(startDate: string) {
    const isEmpty = numbers.every((number) => !form.dates[number])
    const fills = isEmpty && startDate !== "" && startDate < facts.defence

    change({
      startDate,
      dates: fills ? spread(startDate, facts) : form.dates,
    })
  }

  async function send(
    what: "saving" | "proposing",
    action: typeof saveCalendarAction
  ) {
    setBusy(what)
    setMessage(undefined)
    setRefused(undefined)
    setErrors({})

    // The button says what it does until the page shows what was saved, so "✓ Saved" never
    // stands beside a form that is off.
    const result = await shown(async () => {
      const answer = await action(projectId, held.seen, form)

      if (answer.status === "saved") {
        setSent({ on: keyOf(held.seen), form })
      }

      return answer
    }).catch(
      // A lost connection throws.
      (): SaveResult => ({ status: "refused", message: NOT_SAVED, errors: {} })
    )

    setBusy(undefined)

    if (result.status === "saved") {
      setMessage("✓ Saved")

      return
    }

    setRefused(result.message)
    setErrors(
      Object.fromEntries(
        Object.entries(result.errors).map(([field, all]) => [field, all?.[0]])
      )
    )
  }

  const error = (field: string, id: string) =>
    errors[field] && (
      <FieldError id={`${id}-error`} className="text-sm">
        {errors[field]}
      </FieldError>
    )

  return (
    <>
      <LeaveGuard active={isDirty && !busy} flush={async () => false} />
      <CalendarFields
        facts={facts}
        calendar={form}
        startLabel={
          <label htmlFor={START_ID}>Semester Project Start Date *</label>
        }
      >
        <DatePicker
          id={START_ID}
          value={form.startDate}
          onChange={pickStart}
          invalid={errors.startDate !== undefined}
          describedBy={errors.startDate ? `${START_ID}-error` : undefined}
          required
        />
        {error("startDate", START_ID)}
      </CalendarFields>
      <CalendarTable
        facts={facts}
        calendar={form}
        today={today}
        target={({ number }, value) => {
          const id = targetId(number)
          const field = `P${number}`

          return (
            <>
              <label htmlFor={id} className="sr-only">
                Target date, {field}
              </label>
              <DatePicker
                id={id}
                value={value}
                onChange={(day) =>
                  change({ ...form, dates: { ...form.dates, [number]: day } })
                }
                invalid={errors[field] !== undefined}
                describedBy={errors[field] ? `${id}-error` : undefined}
              />
              {error(field, id)}
            </>
          )
        }}
      />
      <LookDock message={message} refusal={refused}>
        <Button
          type="button"
          variant="ghost"
          disabled={
            isBusy || form.startDate === "" || form.startDate >= facts.defence
          }
          onClick={() =>
            change({ ...form, dates: spread(form.startDate, facts) })
          }
        >
          Spread the phases again
        </Button>
        <Button
          type="button"
          variant="secondary"
          disabled={isBusy}
          onClick={() => void send("saving", saveCalendarAction)}
        >
          {busy === "saving" ? "Saving…" : "Save draft"}
        </Button>
        <Button
          type="button"
          disabled={isBusy}
          onClick={() => void send("proposing", proposeCalendarAction)}
        >
          {busy === "proposing" ? "Proposing…" : "Propose to supervisor"}
        </Button>
      </LookDock>
    </>
  )
}
