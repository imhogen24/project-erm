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

// Holds the one panel, over whichever page is open. The layout stays while people
// move between pages, so the panel keeps its search and its open entry until a
// reload.
export function StandardsProvider({ children }: { children: ReactNode }) {
  const [isOpen, setIsOpen] = useState(false)
  const address = `${usePathname()}?${useSearchParams()}`
  const [seen, setSeen] = useState(address)

  // Another page, such as with the browser's Back, closes it.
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
