"use client"

import { usePathname, useSearchParams } from "next/navigation"
import {
  createContext,
  useCallback,
  useContext,
  useState,
  type ReactNode,
} from "react"

import { StandardsPanel } from "@/components/standards/standards-panel"

const OpenStandards = createContext<() => void>(() => undefined)

const OpenStandard = createContext<(key: string) => void>(() => undefined)

// Opens the panel Standards and methods, from any component of a signed-in page.
export const useOpenStandards = () => useContext(OpenStandards)

// Opens the panel on one entry, by its key. The way back leads to the list.
export const useOpenStandard = () => useContext(OpenStandard)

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
  const [openKey, setOpenKey] = useState<string>()
  const address = addressOf(usePathname(), useSearchParams())
  const [seen, setSeen] = useState(address)

  // Another page, such as with the browser's Back, closes it, and so does an earlier
  // version of a screen.
  if (address !== seen) {
    setSeen(address)
    setIsOpen(false)
  }

  const open = useCallback(() => setIsOpen(true), [])

  const openOne = useCallback((key: string) => {
    setOpenKey(key)
    setIsOpen(true)
  }, [])

  return (
    <OpenStandards.Provider value={open}>
      <OpenStandard.Provider value={openOne}>{children}</OpenStandard.Provider>
      <StandardsPanel
        isOpen={isOpen}
        openKey={openKey}
        onOpenChange={setIsOpen}
        onOpenKey={setOpenKey}
      />
    </OpenStandards.Provider>
  )
}
