"use client"

import { useEffect, useRef, useState, type ReactNode } from "react"

import { TableBox } from "@imhogen/ui/components/sheet-table"
import { Button } from "@imhogen/ui/components/ui/button"
import { FieldError } from "@imhogen/ui/components/ui/field"
import { cn } from "@imhogen/ui/lib/utils"
import { NOT_SAVED } from "@/components/groups/form-dialog"
import { Line } from "@/components/table-line"
import type { ShownScreenAiEntry } from "@/lib/ai-check"

import { focusSoon } from "./focus-place"
import { CHECK_AI_ID, SCREEN_AI_BOX_ID, useScreenAi } from "./screen-ai-context"

const headingId = (id: string) => `screen-ai-entry-${id}`

function Part({
  label,
  look,
  children,
}: {
  label: string
  look?: string
  children: ReactNode
}) {
  return (
    <div className="grid not-last:border-b not-last:border-foreground/20 @xl:grid-cols-[minmax(0,1fr)_minmax(0,2fr)]">
      <dt className="bg-muted/30 px-4 pt-2.5 text-sm text-muted-foreground @xl:border-r @xl:border-foreground/20 @xl:pb-2.5">
        {label}
      </dt>
      <dd className={cn("flex flex-col gap-1 px-4 py-2.5 text-sm", look)}>
        {children}
      </dd>
    </div>
  )
}

const given = (value: string) => (value === "" ? "Not given" : value)

type Said = { label: string; lines: string[]; was?: string; look?: string }

// New values, and the items of a list a note is about.
const itemsOf = (
  entry: Exclude<ShownScreenAiEntry, { entryKind: "warning" }>
): Said[] =>
  entry.entryKind === "proposal"
    ? entry.gives.map(({ label, text, was }) => ({
        label,
        lines: [given(text)],
        was,
        look:
          text === "" && was === undefined
            ? "text-muted-foreground"
            : "changed-answer",
      }))
    : entry.about
      ? [{ label: entry.about.label, lines: entry.about.texts }]
      : []

// What the entry says, each under its label. A warning is the app's and has no quote.
const partsOf = (entry: ShownScreenAiEntry): Said[] =>
  entry.entryKind === "warning"
    ? [
        { label: "What the app found", lines: [entry.sentence] },
        { label: "What to try", lines: [entry.advice] },
      ]
    : [
        ...itemsOf(entry),
        { label: "Why", lines: [entry.why] },
        // The app quotes nothing for a note of its own.
        ...(entry.quote === ""
          ? []
          : [{ label: "From the sheet", lines: [`“${entry.quote}”`] }]),
      ]

// Two warnings of one kind may be about one table, so its button says about what.
const nameOf = (entry: ShownScreenAiEntry) =>
  entry.entryKind === "warning" && entry.place.type === "table"
    ? `${entry.title}, ${entry.whereLabel}, ${entry.key}`
    : `${entry.title}, ${entry.whereLabel}`

type Step = "accept" | "reject" | "dismiss"

const busyText = {
  accept: "Accepting…",
  reject: "Rejecting…",
  dismiss: "Dismissing…",
} satisfies Record<Step, string>

type Refused = {
  id: string
  message: string
  // The server said no, so the page shows an older state.
  isOld: boolean
  step: Step
}

// What a check of the screen found and nobody decided, above its form: the app's
// warnings, then the AI's suggestions and notes. Only accepting one changes the sheet.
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

  const { entries, mayDecide, focusPlace, readAgain, takeAway } = ai
  const { dismiss, accept } = ai

  async function decide(id: string, step: Step) {
    const at = entries.findIndex((each) => each.id === id)
    const next = entries[at + 1] ?? entries[at - 1]
    const nextId = next ? headingId(next.id) : ""

    setRefused(undefined)
    setWorking({ id, step })

    // Accepting may end the next one too, such as a note about what just changed.
    const run =
      step === "accept"
        ? accept(id, [nextId, SCREEN_AI_BOX_ID, CHECK_AI_ID])
        : dismiss(id)

    // A lost connection throws.
    const result = await run.catch(() => ({
      status: "lost" as const,
      message: NOT_SAVED,
    }))

    setWorking(undefined)

    if (result.status === "saved") {
      if (step !== "accept") {
        takeAway(id)
        focusSoon([nextId, CHECK_AI_ID])
      }

      return
    }

    setRefused({
      id,
      message: result.message,
      isOld: result.status === "refused",
      step,
    })
  }

  function reload({ id, step }: Refused) {
    // The sheet may be older than what is stored, and only a new page brings that.
    if (step === "accept") {
      window.location.reload()

      return
    }

    setRefused(undefined)
    readAgain(true)
    focusSoon([headingId(id)])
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
          const isProposal = entry.entryKind === "proposal"
          const stop = isProposal ? entry.stop : undefined

          const stepButton = (label: string, step: Step) => (
            <Button
              type="button"
              variant={step === "accept" ? "default" : "secondary"}
              disabled={working !== undefined}
              aria-label={`${label}: ${nameOf(entry)}`}
              onClick={() => void decide(id, step)}
            >
              {working?.id === id && working.step === step
                ? busyText[step]
                : label}
            </Button>
          )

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
                {partsOf(entry).map(({ label, lines, was, look }) => (
                  <Part key={label} label={label} look={look}>
                    {lines.map((line) => (
                      <Line key={line} typed>
                        {line}
                      </Line>
                    ))}
                    {was !== undefined && (
                      <Line typed quiet>
                        Was: {given(was)}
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
                  {mayDecide && (
                    <div className="flex flex-wrap gap-2">
                      {refusedHere?.isOld ? (
                        <Button
                          type="button"
                          variant="secondary"
                          onClick={() => reload(refusedHere)}
                        >
                          Reload
                        </Button>
                      ) : isProposal ? (
                        <>
                          {!stop && stepButton("Accept", "accept")}
                          {stepButton("Reject", "reject")}
                        </>
                      ) : (
                        stepButton("Dismiss", "dismiss")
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
