"use client"

import { PushPinIcon } from "@phosphor-icons/react"
import { useId } from "react"

import { Button } from "@imhogen/ui/components/ui/button"

// Keeps the open page in the menu, or takes it out again. The pushpin is filled while the
// page is kept. Its words stand beside it while the pointer or the keyboard is on it. When
// it cannot be pressed, `reason` is beside it, always in view.
export function LookPin({
  isPinned,
  reason,
  isRefused = false,
  onPress,
}: {
  isPinned: boolean
  reason?: string
  // The reason is about the last press, and the button works.
  isRefused?: boolean
  onPress: () => void
}) {
  const reasonId = useId()
  const isOff = reason !== undefined && !isRefused
  const words = isPinned ? "Unpin this page" : "Pin this page"

  return (
    <>
      <Button
        type="button"
        variant="ghost"
        size="sm"
        aria-label={words}
        aria-pressed={isPinned}
        aria-disabled={isOff || undefined}
        aria-describedby={reason && reasonId}
        title={words}
        onClick={isOff ? undefined : onPress}
        className="look-pin"
      >
        <PushPinIcon aria-hidden weight={isPinned ? "fill" : "regular"} />
        <span aria-hidden className="look-pin-words">
          {words}
        </span>
      </Button>
      <span
        id={reasonId}
        role="status"
        className={reason ? "look-pin-reason" : "sr-only"}
      >
        {reason}
      </span>
    </>
  )
}
