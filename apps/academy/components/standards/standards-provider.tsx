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

// Opens the panel Standards and methods, from any component of a signed-in page.
export const useOpenStandards = () => useContext(OpenStandards)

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
  const address = addressOf(usePathname(), useSearchParams())
  const [seen, setSeen] = useState(address)

  // Another page, such as with the browser's Back, closes it, and so does an earlier
  // version of a screen.
  if (address !== seen) {
    setSeen(address)
    setIsOpen(false)
  }

  const open = useCallback(() => setIsOpen(true), [])

  return (
    <OpenStandards.Provider value={open}>
      {children}
      <StandardsPanel isOpen={isOpen} onOpenChange={setIsOpen} />
    </OpenStandards.Provider>
  )
}
