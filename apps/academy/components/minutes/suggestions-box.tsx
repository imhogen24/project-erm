"use client"

import { useEffect, useRef, useState, type ReactNode } from "react"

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
} from "@/lib/minutes/suggestions"

export const SUGGESTIONS_ID = "minutes-suggestions"

// One entry of the box. What only a suggestion on a screen has is left out by the minutes.
export type SuggestionEntry = {
  id: string
  title: string
  // The row's first text, of a new row.
  about?: string
  // Where it is in the sheet, as a button that leads there.
  where?: { name: string; onOpen: () => void }
  cells: readonly ShownCell[]
  why?: string
  // "" for one that rests on no text.
  quote: string
  // Something only a person can put right: there is nothing to accept.
  isNote?: boolean
}

const headingId = (id: string) => `suggestion-${id}`

const shown = (value: string) => (value === "" ? "Not given" : value)

// A label beside its answer, under it on a phone.
function Labelled({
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

function Cell({ cell: { label, now, was } }: { cell: ShownCell }) {
  return (
    <Labelled
      label={label}
      className={cn(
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
    </Labelled>
  )
}

function rejectWord(isNote: boolean, isWorking: boolean) {
  if (isNote) {
    return isWorking ? "Dismissing…" : "Dismiss"
  }

  return isWorking ? "Rejecting…" : "Reject"
}

type Refused = {
  id: string
  message: string
  // The server said no, so the panel shows an older state.
  isOld: boolean
}

// What the AI proposed and nobody decided yet, above the form of the minutes or the sheet
// of a screen. Only accepting one changes an answer.
export function SuggestionsBox({
  suggestions,
  titleId = SUGGESTIONS_ID,
  quoteLabel = "From the notes",
  stops,
  mayDecide,
  onAccept,
  onReject,
  onWorking,
  onReload,
}: {
  suggestions: readonly SuggestionEntry[]
  titleId?: string
  // Whose words a quote is.
  quoteLabel?: string
  // Why one cannot be accepted any more, by its ID.
  stops: Readonly<Record<string, string>>
  mayDecide: boolean
  // Undefined when what is typed could not be saved first.
  onAccept: (id: string) => Promise<DecideResult | undefined>
  onReject: (id: string) => Promise<DecideResult | undefined>
  // While one is decided nothing can be typed: the form is read again after it.
  onWorking: (isWorking: boolean) => void
  // Reads what is shown again, and gives the focus to the first element with one of these
  // IDs that is still there. Without one, the caller says where it goes.
  onReload: (...focusIds: string[]) => void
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

  // Those after it, then those before it, the nearest first.
  const nextOf = (id: string) => {
    const ids = suggestions.map((each) => headingId(each.id))
    const at = ids.indexOf(headingId(id))

    return [...ids.slice(at + 1), ...ids.slice(0, at).toReversed()]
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
      // Stays off until what is shown is read again.
      onReload(...nextOf(id))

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
      titleId={titleId}
      className="@container shrink-0"
    >
      <ul>
        {suggestions.map((entry) => {
          const { id, title, where, cells, why, quote, isNote = false } = entry
          const about = entry.about ?? where?.name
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
                {where && (
                  <Labelled label="Where">
                    <button
                      type="button"
                      className="w-fit text-left [overflow-wrap:anywhere] underline underline-offset-4 outline-none focus-visible:ring-2 focus-visible:ring-ring"
                      onClick={where.onOpen}
                    >
                      {where.name}
                    </button>
                  </Labelled>
                )}
                {cells.map((cell) => (
                  <Cell key={cell.label} cell={cell} />
                ))}
                {why !== undefined && (
                  <Cell cell={{ label: "Why", now: why }} />
                )}
                {quote !== "" && (
                  <Cell cell={{ label: quoteLabel, now: `“${quote}”` }} />
                )}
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
                          {!stop && !isNote && (
                            <Button
                              type="button"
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
                            variant="secondary"
                            disabled={isBusy}
                            aria-label={`${isNote ? "Dismiss" : "Reject"}: ${named}`}
                            onClick={() => void decide(id, "reject", onReject)}
                          >
                            {rejectWord(
                              isNote,
                              isWorking && working.step === "reject"
                            )}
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
