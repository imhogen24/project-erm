"use client"

import { CaretDownIcon } from "@phosphor-icons/react"
import {
  useRef,
  useState,
  type ComponentProps,
  type MouseEvent,
  type ReactElement,
  type ReactNode,
} from "react"

import { Button } from "@imhogen/ui/components/ui/button"
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@imhogen/ui/components/ui/popover"
import { cn } from "@imhogen/ui/lib/utils"

// A button that opens links over the page and closes after a choice: Menu on a phone, More
// at the end of the tabs, the phases where they have no room beside the page, and what
// stands behind the person.
export function NavMenu({
  label = "Menu",
  trigger,
  align = "end",
  className,
  isProject,
  children,
}: {
  // The name of what opens.
  label?: string
  // The button. Left out, it says Menu.
  trigger?: ReactElement
  align?: ComponentProps<typeof PopoverContent>["align"]
  className?: string
  // Whether it holds the places of a project.
  isProject?: boolean
  children: ReactNode
}) {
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
        {trigger ?? (
          <Button
            variant="ghost"
            size="sm"
            data-nav-menu
            className="gap-1 px-2"
          >
            Menu
            <CaretDownIcon aria-hidden className="look-icon" />
          </Button>
        )}
      </PopoverTrigger>
      <PopoverContent
        align={align}
        collisionPadding={16}
        aria-label={label}
        data-project={isProject}
        onCloseAutoFocus={(event) => {
          if (isPanelOpening.current) {
            isPanelOpening.current = false
            event.preventDefault()
          }
        }}
        className={cn(
          "look-menu max-h-(--radix-popover-content-available-height) w-80 p-0",
          className
        )}
      >
        <div onClick={closeOnChoice} className="flex min-h-0 flex-1 flex-col">
          {children}
        </div>
      </PopoverContent>
    </Popover>
  )
}
