"use client"

import { useEffect, useRef, useState, type ReactNode } from "react"

import { TableBox } from "@imhogen/ui/components/sheet-table"
import { Button } from "@imhogen/ui/components/ui/button"
import { FieldError } from "@imhogen/ui/components/ui/field"
import { NOT_SAVED } from "@/components/groups/form-dialog"
import { cn } from "@imhogen/ui/lib/utils"
import { Line } from "@/components/table-line"
import type { ShownScreenAiEntry } from "@/lib/ai-check"

import { focusSoon } from "./focus-place"
import { CHECK_AI_ID, SCREEN_AI_BOX_ID, useScreenAi } from "./screen-ai-context"

const headingId = (id: string) => `screen-ai-entry-${id}`

function Part({
  label,
  className,
  children,
}: {
  label: string
  className?: string
  children: ReactNode
}) {
  return (
    <div className="grid not-last:border-b not-last:border-foreground/20 @xl:grid-cols-[minmax(0,1fr)_minmax(0,2fr)]">
      <dt className="bg-muted/30 px-4 pt-2.5 text-sm text-muted-foreground @xl:border-r @xl:border-foreground/20 @xl:pb-2.5">
        {label}
      </dt>
      <dd className={cn("flex flex-col gap-1 px-4 py-2.5 text-sm", className)}>
        {children}
      </dd>
    </div>
  )
}

// What the entry says, each under its label. A warning is the app's and has no quote, and
// only a change has new values.
const partsOf = (
  entry: ShownScreenAiEntry
): { label: string; text: string; was?: string }[] =>
  entry.entryKind === "warning"
    ? [
        { label: "What the app found", text: entry.sentence },
        { label: "What to try", text: entry.advice },
      ]
    : [
        ...(entry.entryKind === "change"
          ? entry.cells.map(({ label, now, was }) => ({
              label,
              text: now,
              was,
            }))
          : []),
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

type Step = "accept" | "dismiss"

type Refused = {
  id: string
  message: string
  // The server said no, so the page shows an older state.
  isOld: boolean
}

// What a check of the screen found and nobody dismissed, above its form: the app's
// warnings, then the notes and changes. Only accepting a change changes an answer.
export function ScreenAiBox() {
  const ai = useScreenAi()
  const [working, setWorking] = useState<{ id: string; step: Step }>()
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

  const { entries, mayDecide, focusPlace, readAgain, takeAway, beginAgain } = ai
  const run = { accept: ai.accept, dismiss: ai.dismiss }

  async function decide(id: string, step: Step) {
    setRefused(undefined)
    setWorking({ id, step })

    // A lost connection throws.
    const result = await run[step](id).catch(() => ({
      status: "lost" as const,
      message: NOT_SAVED,
    }))

    if (result.status === "saved") {
      const at = entries.findIndex((each) => each.id === id)
      const next = entries[at + 1] ?? entries[at - 1]
      const focusIds = [next ? headingId(next.id) : "", CHECK_AI_ID]

      if (step === "accept") {
        // The form and this box are drawn anew, so the buttons stay off until then.
        await beginAgain([focusIds[0]!, SCREEN_AI_BOX_ID, CHECK_AI_ID])
        setWorking(undefined)

        return
      }

      setWorking(undefined)
      takeAway(id)
      focusSoon(focusIds)

      return
    }

    setWorking(undefined)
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
          const isChange = entry.entryKind === "change"
          const stop = isChange ? entry.stop : undefined
          const step = working?.id === id ? working.step : undefined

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
                {partsOf(entry).map(({ label, text, was }) => (
                  <Part
                    key={label}
                    label={label}
                    className={was === undefined ? undefined : "changed-answer"}
                  >
                    <Line typed>{text}</Line>
                    {was !== undefined && (
                      <Line typed quiet>
                        Was: {was === "" ? "Not given" : was}
                      </Line>
                    )}
                  </Part>
                ))}
              </dl>
              {(mayDecide || stop) && (
                <div
                  ref={refusedHere ? refusal : undefined}
                  className="flex flex-col items-start gap-3 border-t border-foreground/20 px-4 py-3"
                >
                  {stop && <p className="text-sm text-destructive">{stop}</p>}
                  {refusedHere && (
                    <FieldError role="alert" className="text-sm">
                      {refusedHere.message}
                    </FieldError>
                  )}
                  {mayDecide && refusedHere?.isOld && (
                    <Button
                      type="button"
                      variant="secondary"
                      onClick={() => {
                        setRefused(undefined)

                        // Somebody else may have accepted it, which the form lacks.
                        if (isChange) {
                          void beginAgain([
                            headingId(id),
                            SCREEN_AI_BOX_ID,
                            CHECK_AI_ID,
                          ])
                        } else {
                          readAgain(true)
                          focusSoon([headingId(id)])
                        }
                      }}
                    >
                      Reload
                    </Button>
                  )}
                  {mayDecide && !refusedHere?.isOld && (
                    <div className="flex flex-wrap gap-2">
                      {isChange && !stop && (
                        <Button
                          type="button"
                          disabled={working !== undefined}
                          aria-label={`Accept: ${nameOf(entry)}`}
                          onClick={() => void decide(id, "accept")}
                        >
                          {step === "accept" ? "Accepting…" : "Accept"}
                        </Button>
                      )}
                      <Button
                        type="button"
                        variant="secondary"
                        disabled={working !== undefined}
                        aria-label={`${isChange ? "Reject" : "Dismiss"}: ${nameOf(entry)}`}
                        onClick={() => void decide(id, "dismiss")}
                      >
                        {step === "dismiss"
                          ? isChange
                            ? "Rejecting…"
                            : "Dismissing…"
                          : isChange
                            ? "Reject"
                            : "Dismiss"}
                      </Button>
                    </div>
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
