"use client"

import { useEffect, useRef, useState } from "react"

import { TableBox } from "@imhogen/ui/components/sheet-table"
import { Button } from "@imhogen/ui/components/ui/button"
import { FieldError } from "@imhogen/ui/components/ui/field"
import { cn } from "@imhogen/ui/lib/utils"
import { NOT_SAVED } from "@/components/groups/form-dialog"
import { Line } from "@/components/table-line"
import {
  suggestionMessages,
  type DecideResult,
  type ShownCell,
  type ShownSuggestion,
} from "@/lib/minutes/suggestions"

export const SUGGESTIONS_ID = "minutes-suggestions"

const headingId = (id: string) => `suggestion-${id}`

const shown = (value: string) => (value === "" ? "Not given" : value)

function Cell({ cell: { label, now, was } }: { cell: ShownCell }) {
  return (
    <div className="grid not-last:border-b not-last:border-foreground/20 @xl:grid-cols-[minmax(0,1fr)_minmax(0,2fr)]">
      <dt className="bg-muted/30 px-4 pt-2.5 text-sm text-muted-foreground @xl:border-r @xl:border-foreground/20 @xl:pb-2.5">
        {label}
      </dt>
      <dd
        className={cn(
          "flex flex-col gap-1 px-4 py-2.5 text-sm",
          now === "" && "text-muted-foreground",
          was !== undefined && "changed-answer"
        )}
      >
        <Line typed>{shown(now)}</Line>
        {was !== undefined && (
          <Line typed quiet>
            Was: {shown(was)}
          </Line>
        )}
      </dd>
    </div>
  )
}

type Refused = {
  id: string
  message: string
  // The server said no, so the panel shows an older state.
  isOld: boolean
}

// What the AI proposed and nobody decided yet, above the form of the minutes. Only
// accepting one changes them.
export function SuggestionsBox({
  suggestions,
  stops,
  mayDecide,
  onAccept,
  onReject,
  onWorking,
  onReload,
}: {
  suggestions: readonly ShownSuggestion[]
  // Why one cannot be accepted any more, by its ID.
  stops: Readonly<Record<string, string>>
  mayDecide: boolean
  // Undefined when what is typed could not be saved first.
  onAccept: (id: string) => Promise<DecideResult | undefined>
  onReject: (id: string) => Promise<DecideResult | undefined>
  // While one is decided nothing can be typed: the form is read again after it.
  onWorking: (isWorking: boolean) => void
  // Reads the minutes again, and gives the focus to the element with this ID, or to
  // their state.
  onReload: (focusId?: string) => void
}) {
  const [working, setWorking] = useState<{ id: string; step: string }>()
  const [refused, setRefused] = useState<Refused>()
  const refusal = useRef<HTMLDivElement>(null)

  // The button that was pressed went off, and lost the focus.
  useEffect(() => {
    if (refused) {
      refusal.current?.querySelector("button")?.focus()
    }
  }, [refused])

  // The one after it, or the one before the last.
  const nextOf = (id: string) => {
    const at = suggestions.findIndex((each) => each.id === id)
    const next = suggestions[at + 1] ?? suggestions[at - 1]

    return next && headingId(next.id)
  }

  async function decide(
    id: string,
    step: "accept" | "reject",
    run: typeof onAccept
  ) {
    setRefused(undefined)
    setWorking({ id, step })
    onWorking(true)

    // A lost connection throws.
    const result = await run(id).catch(() => ({
      status: "lost" as const,
      message: NOT_SAVED,
    }))

    if (result?.status === "saved") {
      // Stays off until the minutes are read again.
      onReload(nextOf(id))

      return
    }

    setWorking(undefined)
    onWorking(false)
    setRefused({
      id,
      message: result?.message ?? suggestionMessages.notSaved,
      isOld: result?.status === "refused",
    })
  }

  const isBusy = working !== undefined

  return (
    <TableBox
      title={`AI suggestions, ${suggestions.length}`}
      titleId={SUGGESTIONS_ID}
      className="@container shrink-0"
    >
      <ul>
        {suggestions.map(({ id, title, about, cells, quote }) => {
          const stop = stops[id]
          const isRefused = refused?.id === id
          const isWorking = working?.id === id
          const named = about === undefined ? title : `${title}, ${about}`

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
                {cells.map((cell) => (
                  <Cell key={cell.label} cell={cell} />
                ))}
                <Cell cell={{ label: "From the notes", now: `“${quote}”` }} />
              </dl>
              {(mayDecide || stop) && (
                <div
                  ref={isRefused ? refusal : undefined}
                  className="flex flex-col gap-3 border-t border-foreground/20 px-4 py-3"
                >
                  {stop && <p className="text-sm text-destructive">{stop}</p>}
                  {isRefused && (
                    <FieldError role="alert" className="text-sm">
                      {refused.message}
                    </FieldError>
                  )}
                  {mayDecide && (
                    <div className="flex flex-wrap gap-2">
                      {isRefused && refused.isOld ? (
                        <Button
                          type="button"
                          variant="secondary"
                          onClick={() => onReload(headingId(id))}
                        >
                          Reload
                        </Button>
                      ) : (
                        <>
                          {!stop && (
                            <Button
                              type="button"
                              variant="secondary"
                              disabled={isBusy}
                              aria-label={`Accept: ${named}`}
                              onClick={() =>
                                void decide(id, "accept", onAccept)
                              }
                            >
                              {isWorking && working.step === "accept"
                                ? "Accepting…"
                                : "Accept"}
                            </Button>
                          )}
                          <Button
                            type="button"
                            variant="outline"
                            disabled={isBusy}
                            aria-label={`Reject: ${named}`}
                            onClick={() => void decide(id, "reject", onReject)}
                          >
                            {isWorking && working.step === "reject"
                              ? "Rejecting…"
                              : "Reject"}
                          </Button>
                        </>
                      )}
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
