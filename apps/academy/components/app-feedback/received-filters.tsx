"use client"

import { useRouter } from "next/navigation"
import { useEffect, useRef, useState, useTransition } from "react"

import { FilterList } from "@/components/finance/payment-filters"
import { LookSearchField } from "@/components/look/search-field"
import {
  feedbackPartFilters,
  feedbackRoleFilters,
  feedbackStateFilters,
  receivedFeedbackAddress,
  type FeedbackQuery,
} from "@/lib/app-feedback"

// How long the search waits after the last key before it narrows the list.
const SEARCH_PAUSE = 250

// The search and the pick lists of Received feedback, which work as those of Payments
// (components/finance/payment-filters.tsx): each change rewrites the page's address, and
// the server narrows the rows.
export function ReceivedFilters({
  query,
  hasQuotes,
}: {
  query: FeedbackQuery
  hasQuotes: boolean
}) {
  const router = useRouter()
  const [pending, startTransition] = useTransition()
  const [typed, setTyped] = useState(query.search)
  // The search this box last sent, and the address's last seen: a new one it did not
  // send, such as Clear search, replaces what is typed.
  const [sent, setSent] = useState(query.search)
  const [seen, setSeen] = useState(query.search)
  const [replaced, setReplaced] = useState(0)
  const [chosen, setChosen] = useState(query)
  // The lists as they were last chosen here while that page is still on its way.
  const lists = pending ? chosen : query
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

  function go(change: Partial<FeedbackQuery>) {
    const next = { ...lists, search: typed, ...change }

    clearTimeout(pause.current)
    setSent(next.search.trim())
    setChosen(next)
    startTransition(() => {
      router.replace(receivedFeedbackAddress(next), { scroll: false })
    })
  }

  return (
    <div
      role="search"
      aria-label="Filter feedback"
      data-pending={pending}
      className="flex w-full flex-wrap items-center gap-2"
    >
      <LookSearchField
        label="Search the texts, and the writer's name and email"
        placeholder="Words, name or email"
        value={typed}
        onChange={(event) => {
          const search = event.target.value

          setTyped(search)
          clearTimeout(pause.current)
          pause.current = setTimeout(() => go({ search }), SEARCH_PAUSE)
        }}
        className="flex-1 basis-56 md:max-w-sm"
      />
      <FilterList
        name="State"
        value={lists.state}
        options={feedbackStateFilters(hasQuotes)}
        onPick={(state) => go({ state })}
      />
      <FilterList
        name="Role"
        value={lists.role}
        options={feedbackRoleFilters}
        isWide
        onPick={(role) => go({ role })}
      />
      <FilterList
        name="Part"
        value={lists.part}
        options={feedbackPartFilters}
        onPick={(part) => go({ part })}
      />
    </div>
  )
}
