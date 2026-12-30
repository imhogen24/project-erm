"use client"

import { InfoIcon } from "@phosphor-icons/react"
import type { ReactNode } from "react"

import { Button } from "@imhogen/ui/components/ui/button"
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@imhogen/ui/components/ui/popover"

// The small "i" at a field or a number, with what it is about in a panel like a menu. It
// opens with a press, as a phone has no pointer to hold over it.
export function LookHint({
  about,
  children,
}: {
  // What it explains, for a screen reader: "About Safety factor".
  about: string
  children: ReactNode
}) {
  return (
    <Popover>
      <PopoverTrigger asChild>
        <Button variant="ghost" size="icon-sm" aria-label={`About ${about}`}>
          <InfoIcon aria-hidden />
        </Button>
      </PopoverTrigger>
      <PopoverContent align="start" className="look-hint">
        {children}
      </PopoverContent>
    </Popover>
  )
}
