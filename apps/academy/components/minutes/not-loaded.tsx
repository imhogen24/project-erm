"use client"

import { EmptyState } from "@imhogen/ui/components/empty-state"
import { Button } from "@imhogen/ui/components/ui/button"
import { LookRowsWaiting } from "@/components/look/waiting"
import { NOT_LOADED } from "@/lib/minutes/words"

// The panel until the server answers, or with why it did not.
export function NotLoaded({
  message,
  onAgain,
}: {
  message: string | undefined
  onAgain: () => void
}) {
  return message === undefined ? (
    <div className="look-drawer-body">
      <LookRowsWaiting hasUnder />
    </div>
  ) : (
    <div role="alert" className="look-drawer-body">
      <EmptyState
        drawing="bracket"
        title={message}
        action={
          message === NOT_LOADED && (
            <Button type="button" variant="secondary" onClick={onAgain}>
              Try again
            </Button>
          )
        }
      />
    </div>
  )
}
