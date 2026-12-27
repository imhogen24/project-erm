"use client"

import { CaretDownIcon } from "@phosphor-icons/react"
import { useRef, useState, type MouseEvent, type ReactNode } from "react"

import { Button } from "@imhogen/ui/components/ui/button"
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@imhogen/ui/components/ui/popover"

// The phone top bar's one menu, holding the links the sidebar has on a wide
// screen.
export function NavMenu({ children }: { children: ReactNode }) {
  const [open, setOpen] = useState(false)

  // Set once a button of the menu opened a panel, which takes the focus.
  const isPanelOpening = useRef(false)

  // The links come from the server, so the menu closes on a click on any, and on
  // a button that opens a panel over the page.
  function closeOnChoice(event: MouseEvent<HTMLElement>) {
    if (!(event.target instanceof Element)) {
      return
    }

    isPanelOpening.current = event.target.closest("[data-closes-menu]") !== null

    if (isPanelOpening.current || event.target.closest("a")) {
      setOpen(false)
    }
  }

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button
          variant="ghost"
          size="sm"
          data-nav-menu
          className="gap-1 px-2 text-sm"
        >
          Menu
          <CaretDownIcon aria-hidden className="size-3.5" />
        </Button>
      </PopoverTrigger>
      <PopoverContent
        align="end"
        collisionPadding={16}
        aria-label="Menu"
        onCloseAutoFocus={(event) => {
          if (isPanelOpening.current) {
            isPanelOpening.current = false
            event.preventDefault()
          }
        }}
        className="max-h-(--radix-popover-content-available-height) w-80 p-0"
      >
        <nav
          aria-label="Main"
          onClick={closeOnChoice}
          className="flex min-h-0 flex-1 flex-col"
        >
          {children}
        </nav>
      </PopoverContent>
    </Popover>
  )
}
