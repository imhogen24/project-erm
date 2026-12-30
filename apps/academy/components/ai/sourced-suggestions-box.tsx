"use client"

import { CaretDownIcon } from "@phosphor-icons/react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { useEffect, useRef, useState, useSyncExternalStore } from "react"

import { TableBox } from "@imhogen/ui/components/sheet-table"
import { Button } from "@imhogen/ui/components/ui/button"
import { FieldError } from "@imhogen/ui/components/ui/field"
import { NOT_SAVED } from "@/components/groups/form-dialog"
import { Line } from "@/components/table-line"
import { focusSoon } from "@/components/tools/focus-place"
import type { DecideResult } from "@/lib/minutes/suggestions"
import {
  sourcedSuggestionMessages,
  type ShownSourcedBox,
  type ShownSourcedSuggestion,
  type ShownSource,
} from "@/lib/sourced-suggestions"

import {
  clearDraftFocus,
  clearDraftNotice,
  getDraftNotice,
  setDeciding,
  subscribeDraftNotice,
} from "./draft-focus"

export const SOURCED_SUGGESTIONS_ID = "ai-suggestions"

const EMPTY: readonly ShownSourcedSuggestion[] = []

const headingId = (id: string) => `sourced-suggestion-${id}`

type Refused = {
  id: string
  message: string
  // The server refused it, so the screen shows an older state.
  isOld: boolean
}

function Row({
  label,
  children,
}: {
  label: string
  children: React.ReactNode
}) {
  return (
    <div className="grid not-last:border-b not-last:border-foreground/20 @xl:grid-cols-[minmax(0,1fr)_minmax(0,2fr)]">
      <dt className="bg-muted/30 px-4 pt-2.5 text-sm text-muted-foreground @xl:border-r @xl:border-foreground/20 @xl:pb-2.5">
        {label}
      </dt>
      <dd className="flex min-w-0 flex-col gap-2 px-4 py-2.5 text-sm">
        {children}
      </dd>
    </div>
  )
}

function SourcesDisclosure({ sources }: { sources: readonly ShownSource[] }) {
  return (
    <details className="group/sources border-t border-foreground/20">
      <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-2 px-4 py-2.5 text-sm text-muted-foreground outline-none hover:text-foreground focus-visible:bg-primary/10 [&::-webkit-details-marker]:hidden">
        <span>Sources, {sources.length}</span>
        <CaretDownIcon
          aria-hidden
          className="size-4 shrink-0 transition-transform group-open/sources:rotate-180 motion-reduce:transition-none"
        />
      </summary>
      <ul className="flex flex-col gap-2 border-t border-foreground/20 bg-muted/30 px-4 py-3 text-sm">
        {sources.map((source, index) => (
          <li
            key={`${source.name}-${source.part ?? ""}-${index}`}
            className="min-w-0 [overflow-wrap:anywhere] text-[var(--text-body)]"
          >
            {source.href ? (
              <Link
                href={source.href}
                className="font-medium text-foreground underline underline-offset-4 outline-none hover:text-primary focus-visible:ring-2 focus-visible:ring-ring"
              >
                {source.name}
              </Link>
            ) : (
              <span className="font-medium text-foreground">{source.name}</span>
            )}
            {source.text ? `. ${source.text}` : ""}
          </li>
        ))}
      </ul>
    </details>
  )
}

// The box AI suggestions for any screen whose entries rest on approved work (thesis
// chapters and defence slides). Stays mounted with an sr-only status region even while
// empty so focus and announcements work across refresh.
export function SourcedSuggestionsBox({
  scope,
  box,
  sheetId,
  onAccept,
  onReject,
}: {
  // Project and screen key so notices and locking stay on this screen alone.
  scope: string
  box: ShownSourcedBox | undefined
  // Takes the focus once the last suggestion is gone.
  sheetId: string
  // Returns undefined when what was typed could not be saved first.
  onAccept: (id: string) => Promise<DecideResult | undefined>
  onReject: (id: string) => Promise<DecideResult | undefined>
}) {
  const router = useRouter()
  const [working, setWorking] = useState<{ id: string; step: string }>()
  const [refused, setRefused] = useState<Refused>()
  const refusal = useRef<HTMLDivElement>(null)
  const decidedId = useRef<string>(undefined)
  const nextFocus = useRef<string>(undefined)
  const reloadFocus = useRef<string>(undefined)

  const latestNotice = useSyncExternalStore(
    subscribeDraftNotice,
    getDraftNotice,
    () => undefined
  )

  const notice = latestNotice?.scope === scope ? latestNotice : undefined

  const suggestions = box?.suggestions ?? EMPTY
  const idsKey = suggestions.map(({ id }) => id).join(",")

  // Clear scoped status and sheet lock when leaving this screen.
  useEffect(
    () => () => {
      clearDraftNotice(scope)
      setDeciding(scope, false)
    },
    [scope]
  )

  // Move focus to the heading of the box once newly drafted sections arrive.
  useEffect(() => {
    if (
      notice?.focusHeading &&
      suggestions.length > 0 &&
      idsKey !== notice.beforeIds
    ) {
      clearDraftFocus(notice.id)
      focusSoon([SOURCED_SUGGESTIONS_ID])
    }
  }, [notice, suggestions.length, idsKey])

  // Move focus to the next suggestion or to the sheet once a decided one leaves.
  useEffect(() => {
    const gone = decidedId.current

    if (gone && !suggestions.some(({ id }) => id === gone)) {
      const target = nextFocus.current ?? sheetId

      decidedId.current = undefined
      nextFocus.current = undefined
      setWorking(undefined)
      setDeciding(scope, false)
      focusSoon([target, sheetId])
    }
  }, [suggestions, sheetId, scope])

  // Focus after clicking Reload on a refused suggestion, even when the same IDs return.
  useEffect(() => {
    const target = reloadFocus.current

    if (target) {
      reloadFocus.current = undefined
      focusSoon([target, sheetId])
    }
  }, [suggestions, sheetId])

  // Focus stays on the action area when a button turns into Reload or stays after error.
  useEffect(() => {
    if (refused) {
      refusal.current?.querySelector("button")?.focus()
    }
  }, [refused])

  const nextOf = (id: string) => {
    const at = suggestions.findIndex((each) => each.id === id)
    const next = suggestions[at + 1] ?? suggestions[at - 1]

    return next ? headingId(next.id) : sheetId
  }

  async function decide(
    id: string,
    step: "accept" | "reject",
    run: (suggestionId: string) => Promise<DecideResult | undefined>
  ) {
    setRefused(undefined)
    setWorking({ id, step })
    setDeciding(scope, true)

    const result = await run(id).catch(() => ({
      status: "lost" as const,
      message: NOT_SAVED,
    }))

    if (result?.status === "saved") {
      decidedId.current = id
      nextFocus.current = nextOf(id)
      router.refresh()

      return
    }

    setWorking(undefined)
    setDeciding(scope, false)
    setRefused({
      id,
      message: result?.message ?? sourcedSuggestionMessages.notSaved,
      isOld: result?.status === "refused",
    })
  }

  const isBusy = working !== undefined

  return (
    <>
      <p role="status" className="sr-only">
        {notice?.announcement ?? ""}
      </p>
      {box && suggestions.length > 0 && (
        <div data-sourced-suggestions={idsKey}>
          <TableBox
            title={`AI suggestions, ${suggestions.length}`}
            titleId={SOURCED_SUGGESTIONS_ID}
            className="@container"
          >
            <ul>
              {suggestions.map(
                ({
                  id,
                  title,
                  heading,
                  paragraphs,
                  isSlide,
                  say,
                  picks,
                  sources,
                  stop,
                }) => {
                  const isRefused = refused?.id === id
                  const isWorking = working?.id === id
                  const named = `${title}, ${heading}`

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
                        <Row label="Heading">
                          <Line typed>{heading}</Line>
                        </Row>
                        {isSlide ? (
                          <Row label="Points">
                            <ul className="flex list-disc flex-col gap-1 pl-4">
                              {paragraphs.map((point, index) => (
                                <li
                                  key={index}
                                  className="min-w-0 [overflow-wrap:anywhere]"
                                >
                                  {point}
                                </li>
                              ))}
                            </ul>
                          </Row>
                        ) : (
                          <Row label="Text">
                            {paragraphs.map((paragraph, index) => (
                              <Line key={index} typed>
                                {paragraph}
                              </Line>
                            ))}
                          </Row>
                        )}
                        {picks.length > 0 && (
                          <Row label="From approved work">
                            <ul className="flex flex-col gap-1">
                              {picks.map(({ code, name }) => (
                                <li
                                  key={code}
                                  className="min-w-0 [overflow-wrap:anywhere]"
                                >
                                  {name}
                                </li>
                              ))}
                            </ul>
                          </Row>
                        )}
                        {say && (
                          <Row label="What to say">
                            <Line typed>{say}</Line>
                          </Row>
                        )}
                      </dl>
                      {sources.length > 0 && (
                        <SourcesDisclosure sources={sources} />
                      )}
                      {(box.mayDecide || stop) && (
                        <div
                          ref={isRefused ? refusal : undefined}
                          className="flex flex-col gap-3 border-t border-foreground/20 px-4 py-3"
                        >
                          {stop && (
                            <p className="text-sm text-destructive">{stop}</p>
                          )}
                          {isRefused && (
                            <FieldError role="alert" className="text-sm">
                              {refused.message}
                            </FieldError>
                          )}
                          {box.mayDecide && (
                            <div className="flex flex-wrap gap-2">
                              {isRefused && refused.isOld ? (
                                <Button
                                  type="button"
                                  variant="secondary"
                                  onClick={() => {
                                    setRefused(undefined)
                                    reloadFocus.current = headingId(id)
                                    router.refresh()
                                  }}
                                >
                                  Reload
                                </Button>
                              ) : (
                                <>
                                  {!stop && (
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
                                    aria-label={`Reject: ${named}`}
                                    onClick={() =>
                                      void decide(id, "reject", onReject)
                                    }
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
                }
              )}
            </ul>
            {(box.notRead.length > 0 || box.notMentioned.length > 0) && (
              <div className="flex flex-col gap-1.5 border-t border-foreground/20 px-4 py-3 text-sm text-muted-foreground">
                {box.notRead.length > 0 && (
                  <p className="[overflow-wrap:anywhere]">
                    Not read, because there is too much:{" "}
                    {box.notRead.join(", ")}.
                  </p>
                )}
                {box.notMentioned.length > 0 && (
                  <p className="[overflow-wrap:anywhere]">
                    Not mentioned: {box.notMentioned.join(", ")}.
                  </p>
                )}
              </div>
            )}
          </TableBox>
        </div>
      )}
    </>
  )
}
