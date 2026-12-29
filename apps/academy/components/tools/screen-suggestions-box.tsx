"use client"

import { useEffect, useRef, useState } from "react"

import { TableBox } from "@imhogen/ui/components/sheet-table"
import { Button } from "@imhogen/ui/components/ui/button"
import { FieldError } from "@imhogen/ui/components/ui/field"
import { cn } from "@imhogen/ui/lib/utils"
import { NOT_SAVED } from "@/components/groups/form-dialog"
import { Line } from "@/components/table-line"
import {
  isNoteActive,
  listNextSlot,
  parseListCell,
  resolvedOptionLetters,
  rowById,
  whyNotAcceptScreen,
  type ScreenDecideResult,
  type ShownScreenSuggestion,
} from "@/lib/ai-suggestions-shown"

import {
  SCREEN_SHEET_ID,
  SCREEN_SUGGESTIONS_ID,
  useScreenAi,
} from "./screen-ai-context"

const headingId = (id: string) => `screen-suggestion-${id}`

const shown = (value: string) => (value === "" ? "Not given" : value)

const capitalised = (word: string) =>
  `${word.charAt(0).toUpperCase()}${word.slice(1)}`

function Row({
  label,
  tinted = false,
  muted = false,
  children,
}: {
  label: string
  tinted?: boolean
  muted?: boolean
  children: React.ReactNode
}) {
  return (
    <div className="grid not-last:border-b not-last:border-foreground/20 @xl:grid-cols-[minmax(0,1fr)_minmax(0,2fr)]">
      <dt className="bg-muted/30 px-4 pt-2.5 text-sm text-muted-foreground @xl:border-r @xl:border-foreground/20 @xl:pb-2.5">
        {label}
      </dt>
      <dd
        className={cn(
          "flex flex-col gap-1 px-4 py-2.5 text-sm",
          muted && "text-muted-foreground",
          tinted && "changed-answer"
        )}
      >
        {children}
      </dd>
    </div>
  )
}

function whereLabelOf(
  suggestion: ShownScreenSuggestion,
  resolvedOptions?: { letter: string; text: string }[]
): string {
  if (suggestion.rowId === null) {
    return suggestion.tableLabel
  }

  if (resolvedOptions && resolvedOptions.length > 0) {
    const noun = capitalised(suggestion.listItemName ?? "option")

    if (resolvedOptions.length === 1) {
      return `${suggestion.rowId}, ${noun} ${resolvedOptions[0]!.letter}`
    }

    const letters = resolvedOptions.map(({ letter }) => letter).join(" and ")

    return `${suggestion.rowId}, ${noun}s ${letters}`
  }

  return suggestion.columnLabel
    ? `${suggestion.rowId}, ${suggestion.columnLabel}`
    : suggestion.rowId
}

// What the AI proposed for this screen and nobody decided yet, above the form.
// Handles changes, notes, list-item additions and table-row additions for any workbook.
export function ScreenSuggestionsBox() {
  const ai = useScreenAi()
  const refused = ai?.refused
  const [busy, setBusy] = useState<{ id: string; step: string }>()
  const refusal = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (refused) {
      refusal.current?.querySelector("button")?.focus()
    }
  }, [refused])

  if (!ai) {
    return null
  }

  const {
    suggestions,
    typedValues,
    mayDecide,
    accept,
    reject,
    setWorking,
    setRefused,
    focusTarget,
  } = ai

  const visible = suggestions.filter((each) => isNoteActive(each, typedValues))

  if (visible.length === 0) {
    return null
  }

  const nextOf = (id: string) => {
    const at = visible.findIndex((each) => each.id === id)
    const next = visible[at + 1] ?? visible[at - 1]

    return next ? headingId(next.id) : SCREEN_SHEET_ID
  }

  async function decide(
    id: string,
    step: "accept" | "reject" | "dismiss",
    run: (id: string, nextFocusId?: string) => Promise<ScreenDecideResult>
  ) {
    setRefused(undefined)
    setBusy({ id, step })
    setWorking(true)

    const result = await run(id, nextOf(id)).catch((): ScreenDecideResult => ({
      status: "refused",
      message: NOT_SAVED,
    }))

    setBusy(undefined)
    setWorking(false)

    if (result.status === "refused") {
      setRefused({
        id,
        message: result.message,
        isStale: Boolean(result.isStale),
      })
    }
  }

  const isBusy = busy !== undefined

  return (
    <TableBox
      title={`AI suggestions, ${visible.length}`}
      titleId={SCREEN_SUGGESTIONS_ID}
      className="@container"
    >
      <ul>
        {visible.map((suggestion) => {
          const {
            id,
            mode,
            kindLabel,
            cells,
            held,
            reason,
            quote,
            addition,
            changeColumns,
          } = suggestion

          const resolvedOptions = resolvedOptionLetters(suggestion, typedValues)
          const whereLabel = whereLabelOf(suggestion, resolvedOptions)

          const stop =
            mode === "note"
              ? undefined
              : whyNotAcceptScreen(suggestion, typedValues)

          const isRefused = refused?.id === id
          const isWorking = busy?.id === id
          const named = `${kindLabel}, ${whereLabel}`

          // For a list addition, compute the letter live from current form values.
          let listAdditionText: string | undefined

          if (
            mode === "addition" &&
            addition?.to === "list" &&
            suggestion.rowId &&
            suggestion.columnKey
          ) {
            const found = rowById(
              typedValues,
              suggestion.tableKey,
              suggestion.rowId
            )

            const items = found
              ? parseListCell(found.row[suggestion.columnKey])
              : []

            const slot = listNextSlot(items, addition.part, addition.labels)
            const noun = capitalised(addition.itemName)

            listAdditionText = `${noun} ${slot.letter}: ${cells[suggestion.columnKey] ?? ""}`
          }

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
                {kindLabel}
              </h3>
              <dl>
                <Row label="Where">
                  {mayDecide ? (
                    <button
                      type="button"
                      onClick={() => focusTarget(suggestion)}
                      className="cursor-pointer self-start text-left underline underline-offset-4 hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
                    >
                      {whereLabel}
                    </button>
                  ) : (
                    <span>{whereLabel}</span>
                  )}
                </Row>

                {mode === "addition" &&
                  addition?.to === "list" &&
                  listAdditionText && (
                    <Row label={`New ${addition.itemName}`} tinted>
                      <Line typed>{listAdditionText}</Line>
                    </Row>
                  )}

                {mode === "addition" &&
                  addition?.to === "table" &&
                  addition.columns.map(({ key, label }) => {
                    const value = cells[key] ?? ""

                    return (
                      <Row
                        key={key}
                        label={label}
                        tinted={value !== ""}
                        muted={value === ""}
                      >
                        <Line typed>{shown(value)}</Line>
                      </Row>
                    )
                  })}

                {mode === "change" &&
                  (changeColumns ?? []).map(({ key, label }) => (
                    <Row key={key} label={label} tinted>
                      <Line typed>{shown(cells[key] ?? "")}</Line>
                      <Line typed quiet>
                        Was: {shown(held[key] ?? "")}
                      </Line>
                    </Row>
                  ))}

                {mode === "note" &&
                  resolvedOptions &&
                  resolvedOptions.length > 0 && (
                    <Row
                      label={
                        resolvedOptions.length > 1
                          ? `${capitalised(suggestion.listItemName ?? "option")}s`
                          : capitalised(suggestion.listItemName ?? "option")
                      }
                    >
                      {resolvedOptions.map(({ letter, text }) => (
                        <Line key={`${letter}-${text}`} typed>
                          {`${capitalised(suggestion.listItemName ?? "option")} ${letter}: ${text}`}
                        </Line>
                      ))}
                    </Row>
                  )}

                <Row label="Why">
                  <Line typed>{reason}</Line>
                </Row>

                {quote !== "" && (
                  <Row label="From your text">
                    <Line typed>{`“${quote}”`}</Line>
                  </Row>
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
                      {isRefused && refused.isStale ? (
                        <Button
                          type="button"
                          variant="secondary"
                          onClick={() => window.location.reload()}
                        >
                          Reload
                        </Button>
                      ) : mode === "note" ? (
                        <Button
                          type="button"
                          variant="secondary"
                          disabled={isBusy}
                          aria-label={`Dismiss: ${named}`}
                          onClick={() => void decide(id, "dismiss", reject)}
                        >
                          {isWorking ? "Dismissing…" : "Dismiss"}
                        </Button>
                      ) : (
                        <>
                          {!stop && (
                            <Button
                              type="button"
                              disabled={isBusy}
                              aria-label={`Accept: ${named}`}
                              onClick={() => void decide(id, "accept", accept)}
                            >
                              {isWorking && busy.step === "accept"
                                ? "Accepting…"
                                : "Accept"}
                            </Button>
                          )}
                          <Button
                            type="button"
                            variant="secondary"
                            disabled={isBusy}
                            aria-label={`Reject: ${named}`}
                            onClick={() => void decide(id, "reject", reject)}
                          >
                            {isWorking && busy.step === "reject"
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
