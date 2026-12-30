"use client"

import { useRef, useState, type RefObject } from "react"

import { Sheet, SheetTitle } from "@imhogen/ui/components/ui/sheet"
import { LookDrawer, LookDrawerBar } from "@/components/look/drawer"
import { LookGhostList, LookLoading } from "@/components/look/ghost"
import { StandardDetail } from "@/components/standards/standard-detail"
import { StandardsList } from "@/components/standards/standards-list"
import type { OwnStandards } from "@/lib/own-standards"
import { standards, type Show } from "@/lib/standards"

// Where the focus goes once the panel closes: its button in the sidebar, or the
// phone's Menu, which closed as the panel opened. With the sidebar closed, the
// button that opens it again. Only one of them is on the screen. A button on the page that
// opened it, such as a name in the library, has it back first.
const RETURNS_TO =
  '[data-standards-button], [data-nav-menu], [data-sidebar-toggle="open"]'

function giveFocusBack(opener: HTMLElement | undefined) {
  if (opener?.isConnected) {
    opener.focus({ preventScroll: true })

    return
  }

  Array.from(document.querySelectorAll<HTMLElement>(RETURNS_TO))
    .find((element) => element.getClientRects().length > 0)
    ?.focus({ preventScroll: true })
}

const TITLE = "Standards and methods"

// The list of standards and methods, or one of them, from the right over the page.
// Everything it was left with is kept here, as its content goes when it closes.
export function StandardsPanel({
  isOpen,
  openKey,
  own,
  isExpected,
  openerRef,
  onOpenChange,
  onOpenKey,
  onTryAgain,
}: {
  isOpen: boolean
  // The entry that is open. Left out, the list is.
  openKey: string | undefined
  // The open page's own entries. Left out where its workspace has none.
  own: OwnStandards | undefined
  // Whether the open entry can be one of them.
  isExpected: boolean
  openerRef: RefObject<HTMLElement | undefined>
  onOpenChange: (isOpen: boolean) => void
  onOpenKey: (key: string | undefined) => void
  onTryAgain: () => void
}) {
  const [search, setSearch] = useState("")
  const [show, setShow] = useState<Show>("All")
  // The entry just left for the list, whose row takes the focus.
  const [leftKey, setLeftKey] = useState<string>()
  const scrollRef = useRef(0)

  const entry = [...(own?.entries ?? []), ...standards].find(
    ({ key }) => key === openKey
  )

  const isWaiting =
    openKey !== undefined && isExpected && own?.state === "reading"

  return (
    <Sheet open={isOpen} onOpenChange={onOpenChange}>
      <LookDrawer
        onCloseAutoFocus={(event) => {
          event.preventDefault()
          setLeftKey(undefined)
          giveFocusBack(openerRef.current)
          openerRef.current = undefined
        }}
      >
        {entry ? (
          <>
            <SheetTitle className="sr-only">{TITLE}</SheetTitle>
            <StandardDetail
              entry={entry}
              onBack={() => {
                setLeftKey(entry.key)
                onOpenKey(undefined)
              }}
            />
          </>
        ) : (
          <>
            <LookDrawerBar title={TITLE} />
            {isWaiting ? (
              <div className="look-drawer-body">
                <LookLoading>
                  <LookGhostList rows={4} isTitleHidden />
                </LookLoading>
              </div>
            ) : (
              <StandardsList
                own={own}
                onTryAgain={onTryAgain}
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
          </>
        )}
      </LookDrawer>
    </Sheet>
  )
}
