"use client"

import { ArrowLeftIcon } from "@phosphor-icons/react"
import { useEffect, useRef } from "react"

import { Button } from "@imhogen/ui/components/ui/button"
import { LookBlock } from "@/components/look/block"
import { LookDetail, LookDetails } from "@/components/look/details"
import { LookDrawerBar } from "@/components/look/drawer"
import { paragraphsOf, type Standard } from "@/lib/standards"

const kindNames = { standard: "Standard", method: "Method" }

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
      <LookDrawerBar
        back={
          <Button
            ref={back}
            variant="ghost"
            onClick={onBack}
            className="look-drawer-back"
          >
            <ArrowLeftIcon aria-hidden />
            All standards and methods
          </Button>
        }
      />
      <div
        role="region"
        aria-label={entry.name}
        tabIndex={0}
        className="look-drawer-body outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset"
      >
        <h2 className="look-drawer-title px-2">
          {entry.code && (
            <span className="block text-sm font-normal text-muted-foreground">
              {entry.code}{" "}
            </span>
          )}
          {entry.name}
        </h2>
        <LookDetails className="px-2">
          <LookDetail label="Kind">{kindNames[entry.kind]}</LookDetail>
          {entry.workspace && (
            <LookDetail label="From">{entry.workspace}</LookDetail>
          )}
          <LookDetail label="Used for" isWide>
            {entry.usedFor}
          </LookDetail>
        </LookDetails>
        <LookBlock title="What it says">
          {paragraphs.length === 0 ? (
            <p className="look-words flex flex-wrap items-center gap-3">
              <span className="status-chip">Placeholder</span>
              The text for this entry is not written yet.
            </p>
          ) : (
            <div className="look-letter-body flex flex-col gap-4 px-2 pt-1">
              {paragraphs.map((paragraph, index) => (
                <p key={index}>{paragraph}</p>
              ))}
            </div>
          )}
        </LookBlock>
      </div>
    </>
  )
}
