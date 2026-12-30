"use client"

import type { ReactNode } from "react"

import { Button } from "@imhogen/ui/components/ui/button"
import { LookBlock, LookNothing } from "@/components/look/block"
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
      <p role="status" className="look-words">
        Loading…
      </p>
    ) : state === "failed" ? (
      <div role="alert">
        <LookNothing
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
      <LookBlock
        title={name}
        count={count || undefined}
        titleId={TITLE_ID}
        className="shrink-0 [overflow-wrap:anywhere]"
      >
        {content}
      </LookBlock>
    )
  )
}
