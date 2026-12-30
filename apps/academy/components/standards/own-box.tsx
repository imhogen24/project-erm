"use client"

import type { ReactNode } from "react"

import { EmptyState } from "@imhogen/ui/components/empty-state"
import { Button } from "@imhogen/ui/components/ui/button"
import { LookPart } from "@/components/look/part"
import { ownStandardMessages, type OwnStandards } from "@/lib/own-standards"

const TITLE_ID = "own-standards"

// The open page's own entries in the panel, titled with the workspace's name. Without a
// row that fits, it is there only to say that they are being read or could not be.
export function OwnBox({
  name,
  count,
  state,
  onTryAgain,
  children,
}: {
  name: string
  // How many rows fit the search.
  count?: number
  // Loading while nothing at all was read yet.
  state: OwnStandards["state"] | "loading"
  onTryAgain?: () => void
  // The rows that fit the search, if any.
  children: ReactNode
}) {
  const content =
    state === "loading" ? (
      <p role="status" className="flex-wrap px-2 py-3">
        Loading…
      </p>
    ) : state === "failed" ? (
      <div role="alert">
        <EmptyState
          size="inline"
          className="flex-wrap px-2 py-3"
          drawing="bracket"
          title={ownStandardMessages.notLoaded}
          action={
            <Button
              variant="secondary"
              onClick={() => {
                // The button goes while they are read, and the title stays.
                document.getElementById(TITLE_ID)?.focus()
                onTryAgain?.()
              }}
            >
              Try again
            </Button>
          }
        />
      </div>
    ) : (
      children
    )

  return (
    content && (
      <LookPart
        title={name}
        count={count || undefined}
        titleId={TITLE_ID}
        className="shrink-0 [overflow-wrap:anywhere]"
      >
        {content}
      </LookPart>
    )
  )
}
