"use client"

import { MagnifyingGlassIcon } from "@phosphor-icons/react"
import { useRouter } from "next/navigation"
import { useEffect, useRef, useState, useTransition } from "react"

import { Input } from "@imhogen/ui/components/ui/input"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@imhogen/ui/components/ui/select"
import {
  teamsAddress,
  teamShowFilters,
  type TeamsQuery,
} from "@/lib/team-overview"

// How long the search waits after the last key before it narrows the list.
const SEARCH_PAUSE = 250

// The search box and Show pick list for Team overview. Each change updates the
// address so a reload or copied link shows the same list.
export function TeamFilters({
  workspaceId,
  query,
}: {
  workspaceId: string
  query: TeamsQuery
}) {
  const router = useRouter()
  const [pending, startTransition] = useTransition()
  const [typed, setTyped] = useState(query.search)
  // Track what this box sent vs what arrived in the address so Clear search or
  // browser navigation resets what is typed.
  const [sent, setSent] = useState(query.search)
  const [seen, setSeen] = useState(query.search)
  const [replaced, setReplaced] = useState(0)
  const pause = useRef<ReturnType<typeof setTimeout>>(undefined)

  if (query.search !== seen) {
    setSeen(query.search)

    if (query.search !== sent) {
      setSent(query.search)
      setTyped(query.search)
      setReplaced(replaced + 1)
    }
  }

  useEffect(() => clearTimeout(pause.current), [replaced])

  useEffect(() => () => clearTimeout(pause.current), [])

  function go(next: TeamsQuery) {
    clearTimeout(pause.current)
    setSent(next.search.trim())
    startTransition(() => {
      router.replace(teamsAddress(workspaceId, next), { scroll: false })
    })
  }

  return (
    <div
      role="search"
      aria-label="Filter teams"
      data-pending={pending}
      className="flex w-full flex-wrap items-center gap-2"
    >
      <div className="relative min-w-0 flex-1 basis-56 md:max-w-sm">
        <MagnifyingGlassIcon
          aria-hidden
          className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground"
        />
        <Input
          type="search"
          aria-label="Search teams"
          placeholder="Search by project, leader or supervisor"
          value={typed}
          onChange={(event) => {
            const search = event.target.value

            setTyped(search)
            clearTimeout(pause.current)
            pause.current = setTimeout(
              () => go({ ...query, search }),
              SEARCH_PAUSE
            )
          }}
          className="h-9 bg-background pl-9 text-sm md:text-sm"
        />
      </div>
      <Select
        value={query.show}
        onValueChange={(value) =>
          go({
            search: typed,
            show:
              teamShowFilters.find((filter) => filter.value === value)?.value ??
              query.show,
          })
        }
      >
        <SelectTrigger aria-label="Show" className="h-9 w-52 text-sm">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {teamShowFilters.map(({ value, label }) => (
            <SelectItem key={value} value={value}>
              {label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  )
}
