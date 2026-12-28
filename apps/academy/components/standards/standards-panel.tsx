"use client"

import { useRef, useState } from "react"

import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
} from "@imhogen/ui/components/ui/sheet"
import { StandardDetail } from "@/components/standards/standard-detail"
import { StandardsList } from "@/components/standards/standards-list"
import { standards, type Show } from "@/lib/standards"

// Where the focus goes once the panel closes: its button in the sidebar, or the
// phone's Menu, which closed as the panel opened. With the sidebar closed, the
// button that opens it again. Only one of them is on the screen.
const RETURNS_TO =
  '[data-standards-button], [data-nav-menu], [data-sidebar-toggle="open"]'

function giveFocusBack() {
  Array.from(document.querySelectorAll<HTMLElement>(RETURNS_TO))
    .find((element) => element.getClientRects().length > 0)
    ?.focus({ preventScroll: true })
}

// The list of standards and methods, or one of them, from the right over the page.
// Everything it was left with is kept here, as its content goes when it closes.
export function StandardsPanel({
  isOpen,
  openKey,
  onOpenChange,
  onOpenKey,
}: {
  isOpen: boolean
  // The entry that is open. Left out, the list is.
  openKey: string | undefined
  onOpenChange: (isOpen: boolean) => void
  onOpenKey: (key: string | undefined) => void
}) {
  const [search, setSearch] = useState("")
  const [show, setShow] = useState<Show>("All")
  // The entry just left for the list, whose row takes the focus.
  const [leftKey, setLeftKey] = useState<string>()
  const scrollRef = useRef(0)
  const entry = standards.find(({ key }) => key === openKey)

  return (
    <Sheet open={isOpen} onOpenChange={onOpenChange}>
      <SheetContent
        side="right"
        aria-describedby={undefined}
        onCloseAutoFocus={(event) => {
          event.preventDefault()
          setLeftKey(undefined)
          giveFocusBack()
        }}
        className="gap-0 data-[side=right]:w-full data-[side=right]:sm:max-w-none data-[side=right]:md:w-3/4 data-[side=right]:xl:w-1/2"
      >
        <SheetHeader className="border-b pr-14">
          <SheetTitle className="text-lg">Standards and methods</SheetTitle>
        </SheetHeader>
        {entry ? (
          <StandardDetail
            entry={entry}
            onBack={() => {
              setLeftKey(entry.key)
              onOpenKey(undefined)
            }}
          />
        ) : (
          <StandardsList
            entries={standards}
            search={search}
            show={show}
            focusKey={leftKey}
            scrollRef={scrollRef}
            onSearch={setSearch}
            onShow={setShow}
            onOpen={onOpenKey}
          />
        )}
      </SheetContent>
    </Sheet>
  )
}
