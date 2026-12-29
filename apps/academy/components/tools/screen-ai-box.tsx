"use client"

import { useEffect, useRef, useState, type ReactNode } from "react"

import { TableBox } from "@imhogen/ui/components/sheet-table"
import { Button } from "@imhogen/ui/components/ui/button"
import { FieldError } from "@imhogen/ui/components/ui/field"
import { NOT_SAVED } from "@/components/groups/form-dialog"
import { Line } from "@/components/table-line"
import type { ShownScreenAiEntry } from "@/lib/ai-check"

import { focusSoon } from "./focus-place"
import { CHECK_AI_ID, SCREEN_AI_BOX_ID, useScreenAi } from "./screen-ai-context"

const headingId = (id: string) => `screen-ai-entry-${id}`

function Part({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="grid not-last:border-b not-last:border-foreground/20 @xl:grid-cols-[minmax(0,1fr)_minmax(0,2fr)]">
      <dt className="bg-muted/30 px-4 pt-2.5 text-sm text-muted-foreground @xl:border-r @xl:border-foreground/20 @xl:pb-2.5">
        {label}
      </dt>
      <dd className="flex flex-col gap-1 px-4 py-2.5 text-sm">{children}</dd>
    </div>
  )
}

// What the entry says, each under its label. A warning is the app's and has no quote.
const partsOf = (entry: ShownScreenAiEntry) =>
  entry.entryKind === "warning"
    ? [
        { label: "What the app found", text: entry.sentence },
        { label: "What to try", text: entry.advice },
      ]
    : [
        { label: "Why", text: entry.why },
        // The app quotes nothing for a note of its own.
        ...(entry.quote === ""
          ? []
          : [{ label: "From the sheet", text: `“${entry.quote}”` }]),
      ]

// Two warnings of one kind may be about one table, so its button says about what.
const nameOf = (entry: ShownScreenAiEntry) =>
  entry.entryKind === "warning" && entry.place.type === "table"
    ? `${entry.title}, ${entry.whereLabel}, ${entry.key}`
    : `${entry.title}, ${entry.whereLabel}`

type Refused = {
  id: string
  message: string
  // The server said no, so the page shows an older state.
  isOld: boolean
}

// What a check of the screen found and nobody dismissed, above its form: the app's
// warnings, then the AI's notes. Nothing in it changes an answer.
export function ScreenAiBox() {
  const ai = useScreenAi()
  const [workingId, setWorkingId] = useState<string>()
  const [refused, setRefused] = useState<Refused>()
  const refusal = useRef<HTMLDivElement>(null)

  // The button that was pressed went off, and lost the focus.
  useEffect(() => {
    if (refused) {
      refusal.current?.querySelector("button")?.focus()
    }
  }, [refused])

  if (!ai || ai.entries.length === 0) {
    return null
  }

  const { entries, mayDecide, focusPlace, readAgain, takeAway } = ai
  const run = ai.dismiss

  async function dismiss(id: string) {
    setRefused(undefined)
    setWorkingId(id)

    // A lost connection throws.
    const result = await run(id).catch(() => ({
      status: "lost" as const,
      message: NOT_SAVED,
    }))

    setWorkingId(undefined)

    if (result.status === "saved") {
      const at = entries.findIndex((each) => each.id === id)
      const next = entries[at + 1] ?? entries[at - 1]

      takeAway(id)
      focusSoon([next ? headingId(next.id) : "", CHECK_AI_ID])

      return
    }

    setRefused({
      id,
      message: result.message,
      isOld: result.status === "refused",
    })
  }

  return (
    <TableBox
      title={`AI suggestions, ${entries.length}`}
      titleId={SCREEN_AI_BOX_ID}
      className="@container shrink-0"
    >
      <ul>
        {entries.map((entry) => {
          const { id, title, whereLabel } = entry
          const refusedHere = refused?.id === id ? refused : undefined

          return (
            <li
              key={id}
              className="not-last:border-b-4 not-last:border-double not-last:border-foreground/20"
            >
              <h3
                id={headingId(id)}
                tabIndex={-1}
                className="border-b border-foreground/20 px-4 py-2.5 text-sm font-medium outline-none focus-visible:underline"
              >
                {title}
              </h3>
              <dl>
                <Part label="Where">
                  {mayDecide ? (
                    <Button
                      type="button"
                      variant="link"
                      className="h-auto w-fit justify-start p-0 text-left text-sm whitespace-normal text-foreground underline underline-offset-4"
                      onClick={() => focusPlace(entry)}
                    >
                      {whereLabel}
                    </Button>
                  ) : (
                    <Line typed>{whereLabel}</Line>
                  )}
                </Part>
                {partsOf(entry).map(({ label, text }) => (
                  <Part key={label} label={label}>
                    <Line typed>{text}</Line>
                  </Part>
                ))}
              </dl>
              {mayDecide && (
                <div
                  ref={refusedHere ? refusal : undefined}
                  className="flex flex-col items-start gap-3 border-t border-foreground/20 px-4 py-3"
                >
                  {refusedHere && (
                    <FieldError role="alert" className="text-sm">
                      {refusedHere.message}
                    </FieldError>
                  )}
                  {refusedHere?.isOld ? (
                    <Button
                      type="button"
                      variant="secondary"
                      onClick={() => {
                        setRefused(undefined)
                        readAgain(true)
                        focusSoon([headingId(id)])
                      }}
                    >
                      Reload
                    </Button>
                  ) : (
                    <Button
                      type="button"
                      variant="secondary"
                      disabled={workingId !== undefined}
                      aria-label={`Dismiss: ${nameOf(entry)}`}
                      onClick={() => void dismiss(id)}
                    >
                      {workingId === id ? "Dismissing…" : "Dismiss"}
                    </Button>
                  )}
                </div>
              )}
            </li>
          )
        })}
      </ul>
    </TableBox>
  )
}
