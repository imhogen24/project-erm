"use client"

import { ArrowLeftIcon } from "@phosphor-icons/react"
import { useEffect, useRef } from "react"

import { FieldItem } from "@imhogen/ui/components/sheet-table"
import { Badge } from "@imhogen/ui/components/ui/badge"
import { Button } from "@imhogen/ui/components/ui/button"
import { paragraphsOf, type Standard } from "@/lib/standards"

const kindNames = { standard: "Standard", method: "Method" }

const answer = "text-sm text-[var(--text-body)] [overflow-wrap:anywhere]"

// One standard or method, in place of the list.
export function StandardDetail({
  entry,
  onBack,
}: {
  entry: Standard
  onBack: () => void
}) {
  const back = useRef<HTMLButtonElement>(null)
  const paragraphs = paragraphsOf(entry)

  // On opening the entry, and on opening the panel that still shows it.
  useEffect(() => back.current?.focus(), [])

  return (
    <>
      <div className="shrink-0 border-b px-4 py-2">
        <Button
          ref={back}
          variant="ghost"
          onClick={onBack}
          className="h-10 gap-2 px-2 text-sm"
        >
          <ArrowLeftIcon aria-hidden className="size-4" />
          All standards and methods
        </Button>
      </div>
      <div
        role="region"
        aria-label={entry.name}
        tabIndex={0}
        className="flex min-h-0 flex-1 flex-col gap-6 overflow-y-auto p-6 outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset"
      >
        <h2 className="text-xl font-semibold [overflow-wrap:anywhere]">
          {entry.code && `${entry.code} `}
          {entry.name}
        </h2>
        <FieldItem label="Kind">
          <p className={answer}>{kindNames[entry.kind]}</p>
        </FieldItem>
        {entry.workspace && (
          <FieldItem label="From">
            <p className={answer}>{entry.workspace}</p>
          </FieldItem>
        )}
        <FieldItem label="Used for">
          <p className={answer}>{entry.usedFor}</p>
        </FieldItem>
        <FieldItem label="What it says">
          {paragraphs.length === 0 ? (
            <>
              <Badge variant="secondary">Placeholder</Badge>
              <p className={answer}>
                The text for this entry is not written yet.
              </p>
            </>
          ) : (
            <div className="flex flex-col gap-3">
              {paragraphs.map((paragraph, index) => (
                <p key={index} className={answer}>
                  {paragraph}
                </p>
              ))}
            </div>
          )}
        </FieldItem>
      </div>
    </>
  )
}
