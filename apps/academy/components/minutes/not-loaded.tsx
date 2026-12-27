"use client"

import { EmptyState } from "@imhogen/ui/components/empty-state"
import { Button } from "@imhogen/ui/components/ui/button"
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
    <p role="status" className="p-6 text-sm text-muted-foreground">
      Loading…
    </p>
  ) : (
    <div role="alert" className="flex min-h-0 flex-1 flex-col">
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
