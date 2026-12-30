"use client"

import { MagnifyingGlassIcon } from "@phosphor-icons/react"
import { useRouter } from "next/navigation"
import { useEffect, useId, useRef, useState, useTransition } from "react"

import { Input } from "@imhogen/ui/components/ui/input"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@imhogen/ui/components/ui/select"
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
      className="flex w-full flex-wrap items-center gap-2"
    >
      <div className="relative min-w-0 flex-1 basis-56 md:max-w-sm">
        <MagnifyingGlassIcon
          aria-hidden
          className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground"
        />
        <Input
          type="search"
          aria-label="Search payments"
          placeholder="Search by project, workspace, payer or reference"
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
          className="h-9 bg-background pl-9 text-sm md:text-sm"
        />
      </div>
      <FilterList
        name="For"
        value={forWhat}
        options={paymentForFilters}
        onPick={(value) => go({ search: typed, state, forWhat: value })}
      />
      <FilterList
        name="State"
        value={state}
        options={paymentFilters}
        onPick={(value) => go({ search: typed, forWhat, state: value })}
      />
    </div>
  )
}

// One pick list with its name before it, as each of them starts on All. Two stand in one
// line where a phone has the room, and share it.
function FilterList<Value extends string>({
  name,
  value,
  options,
  onPick,
}: {
  name: string
  value: Value
  options: readonly { value: Value; label: string }[]
  onPick: (value: Value) => void
}) {
  const id = useId()

  return (
    <div className="flex min-w-0 flex-[1_1_9rem] items-center gap-2 md:flex-none">
      <label htmlFor={id} className="shrink-0 text-sm text-muted-foreground">
        {name}
      </label>
      <Select
        value={value}
        onValueChange={(next) =>
          onPick(
            options.find((option) => option.value === next)?.value ?? value
          )
        }
      >
        <SelectTrigger
          id={id}
          className="h-9 w-full min-w-0 flex-1 text-sm md:w-36 md:flex-none"
        >
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {options.map((option) => (
            <SelectItem key={option.value} value={option.value}>
              {option.label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  )
}
