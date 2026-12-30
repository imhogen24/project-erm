"use client"

import { useRouter } from "next/navigation"
import { useEffect, useRef, useState, useTransition } from "react"

import { LookFilterList } from "@/components/look/filter-list"
import { LookSearchField } from "@/components/look/search-field"
import {
  paymentFilters,
  paymentForFilters,
  paymentsAddress,
  type PaymentsQuery,
} from "@/lib/finance-payments"

// How long the search waits after the last key before it narrows the list.
const SEARCH_PAUSE = 250

// The search and the state of the list of payments. Each change rewrites the page's
// address, and the page narrows the rows on the server, as ProjectFilters of the ERM does.
export function PaymentFilters({ query }: { query: PaymentsQuery }) {
  const router = useRouter()
  const [pending, startTransition] = useTransition()
  const [typed, setTyped] = useState(query.search)
  // The search this box last sent, and the address's last seen: a new one it did not
  // send, such as Clear search, replaces what is typed.
  const [sent, setSent] = useState(query.search)
  const [seen, setSeen] = useState(query.search)
  const [replaced, setReplaced] = useState(0)
  const [chosen, setChosen] = useState(query)
  // The two lists as they were last chosen here while that page is still on its way, so
  // typing meanwhile does not undo the choice, and otherwise as the address has them.
  const { forWhat, state } = pending ? chosen : query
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

  function go(next: PaymentsQuery) {
    clearTimeout(pause.current)
    setSent(next.search.trim())
    setChosen(next)
    startTransition(() => {
      router.replace(paymentsAddress(next), { scroll: false })
    })
  }

  return (
    <div
      role="search"
      aria-label="Filter payments"
      data-pending={pending}
      className="flex w-full flex-wrap items-end gap-3"
    >
      <LookSearchField
        label="Search payments"
        placeholder="Name, payer or reference"
        value={typed}
        onChange={(event) => {
          const search = event.target.value

          setTyped(search)
          clearTimeout(pause.current)
          pause.current = setTimeout(
            () => go({ search, forWhat, state }),
            SEARCH_PAUSE
          )
        }}
        className="flex-1 basis-56 md:max-w-sm"
      />
      <LookFilterList
        name="For"
        value={forWhat}
        options={paymentForFilters}
        onPick={(value) => go({ search: typed, state, forWhat: value })}
      />
      <LookFilterList
        name="State"
        value={state}
        options={paymentFilters}
        onPick={(value) => go({ search: typed, forWhat, state: value })}
      />
    </div>
  )
}
