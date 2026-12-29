"use client"

import { usePathname, useSearchParams } from "next/navigation"
import {
  createContext,
  useCallback,
  useContext,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react"

import { StandardsPanel } from "@/components/standards/standards-panel"
import { useOwnStandards } from "@/components/standards/use-own-standards"
import type { OwnStandards, StandardsPlace } from "@/lib/own-standards"
import { standards } from "@/lib/standards"

const OpenStandards = createContext<() => void>(() => undefined)

// `from` has the focus again once the panel closes. Left out, the menu's button has it.
type OpenOne = (key: string, from?: HTMLElement) => void

const OpenStandard = createContext<OpenOne>(() => undefined)

const TellPlace = createContext<(place: StandardsPlace | undefined) => void>(
  () => undefined
)

const Own = createContext<{ own?: OwnStandards; read: () => void }>({
  read: () => undefined,
})

// Opens the panel Standards and methods, from any component of a signed-in page.
export const useOpenStandards = () => useContext(OpenStandards)

// Opens the panel on one entry, by its key. The way back leads to the list.
export const useOpenStandard = () => useContext(OpenStandard)

// The own entries of the open page's workspace, and what reads them again.
export const useOwnEntries = () => useContext(Own)

// Says which workspace's own entries belong to the open page. Only a page that let the
// person in draws it. It is told before the page is painted, so the entries of another
// workspace never show on it.
export function StandardsHere({
  workspaceId,
  name,
  projectId,
}: StandardsPlace) {
  const tellPlace = useContext(TellPlace)

  useLayoutEffect(() => {
    tellPlace({ workspaceId, name, projectId })

    return () => tellPlace(undefined)
  }, [workspaceId, name, projectId, tellPlace])

  return null
}

// The page that is open. What a list on it is searched by is left out: that is sent a
// moment after the last key, on the same page.
function addressOf(path: string, search: { toString: () => string }) {
  const others = new URLSearchParams(search.toString())

  others.delete("q")

  return `${path}?${others}`
}

// Holds the one panel, over whichever page is open. The layout stays while people
// move between pages, so the panel keeps its search and its open entry until a
// reload.
export function StandardsProvider({ children }: { children: ReactNode }) {
  const [isOpen, setIsOpen] = useState(false)
  // The open entry, and the workspace of the page it was opened on.
  const [opened, setOpened] = useState<{ key: string; on?: string }>()
  const openerRef = useRef<HTMLElement>(undefined)
  const { here, setHere, own, read } = useOwnStandards()
  const on = here?.workspaceId
  const address = addressOf(usePathname(), useSearchParams())
  const [seen, setSeen] = useState(address)

  // Another page, such as with the browser's Back, closes it, and so does an earlier
  // version of a screen.
  if (address !== seen) {
    setSeen(address)
    setIsOpen(false)
  }

  // The open entry was removed meanwhile, so the list is there again.
  if (
    opened !== undefined &&
    opened.on === on &&
    own?.state === "found" &&
    ![...own.entries, ...standards].some(({ key }) => key === opened.key)
  ) {
    setOpened(undefined)
  }

  const open = useCallback(() => {
    openerRef.current = undefined
    setIsOpen(true)
    read()
  }, [read])

  const show = useCallback(
    (key: string | undefined) =>
      setOpened(key === undefined ? undefined : { key, on }),
    [on]
  )

  const openOne = useCallback<OpenOne>(
    (key, from) => {
      openerRef.current = from
      show(key)
      setIsOpen(true)
      read()
    },
    [read, show]
  )

  const entries = useMemo(() => ({ own, read }), [own, read])

  return (
    <OpenStandards.Provider value={open}>
      <OpenStandard.Provider value={openOne}>
        <TellPlace.Provider value={setHere}>
          <Own.Provider value={entries}>{children}</Own.Provider>
        </TellPlace.Provider>
      </OpenStandard.Provider>
      <StandardsPanel
        isOpen={isOpen}
        openKey={opened?.key}
        own={own}
        // One that was opened here may still be on its way.
        isExpected={on !== undefined && opened?.on === on}
        openerRef={openerRef}
        onOpenChange={setIsOpen}
        onOpenKey={show}
        onTryAgain={read}
      />
    </OpenStandards.Provider>
  )
}
