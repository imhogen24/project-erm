"use client"

import { MagnifyingGlassIcon } from "@phosphor-icons/react"
import { usePathname, useRouter } from "next/navigation"
import { useEffect, useRef, useState, useTransition } from "react"

import { Input } from "@imhogen/ui/components/ui/input"

// How long the search waits after the last key before it narrows the list.
const SEARCH_PAUSE = 250

// A company-wide list's search, such as the archive's: what is typed
// rewrites the address's `q` after a short pause, and the page narrows its
// rows on the server, as the home page's search does (ProjectFilters).
export function ListSearch({
  label,
  placeholder,
  query,
}: {
  label: string
  placeholder: string
  query: string
}) {
  const router = useRouter()
  const pathname = usePathname()
  const [pending, startTransition] = useTransition()
  const [typed, setTyped] = useState(query)
  // The search this box last sent, and the address's last seen: a new
  // search it didn't send, such as the menu's link back to the whole list,
  // replaces what is typed.
  const [sent, setSent] = useState(query)
  const [seen, setSeen] = useState(query)
  // Counts those replacements, each dropping a search still waiting to go.
  const [replaced, setReplaced] = useState(0)
  const pause = useRef<ReturnType<typeof setTimeout>>(undefined)

  if (query !== seen) {
    setSeen(query)

    if (query !== sent) {
      setSent(query)
      setTyped(query)
      setReplaced(replaced + 1)
    }
  }

  useEffect(() => clearTimeout(pause.current), [replaced])

  useEffect(() => () => clearTimeout(pause.current), [])

  return (
    <div
      role="search"
      aria-label={label}
      data-pending={pending}
      className="relative w-full min-w-0 md:max-w-sm"
    >
      <MagnifyingGlassIcon
        aria-hidden
        className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground"
      />
      <Input
        type="search"
        aria-label={label}
        placeholder={placeholder}
        value={typed}
        onChange={(event) => {
          const value = event.target.value

          setTyped(value)
          clearTimeout(pause.current)
          pause.current = setTimeout(() => {
            const search = value.trim()
              ? `?${new URLSearchParams({ q: value.trim() })}`
              : ""

            setSent(value.trim())

            startTransition(() => {
              router.replace(`${pathname}${search}`, { scroll: false })
            })
          }, SEARCH_PAUSE)
        }}
        className="h-9 bg-background pl-9 text-sm md:text-sm"
      />
    </div>
  )
}
