"use client"

import { MagnifyingGlassIcon } from "@phosphor-icons/react"
import { useEffect, useRef, type RefObject } from "react"

import { EmptyState } from "@imhogen/ui/components/empty-state"
import { SegmentedChoice } from "@imhogen/ui/components/segmented-choice"
import { Button } from "@imhogen/ui/components/ui/button"
import { Input } from "@imhogen/ui/components/ui/input"
import { LookBlock } from "@/components/look/block"
import { OwnBox } from "@/components/standards/own-box"
import type { OwnStandards } from "@/lib/own-standards"
import {
  findStandards,
  isPlaceholder,
  showOptions,
  type Show,
  type Standard,
} from "@/lib/standards"

const choices = showOptions.map((value) => ({ value }))

const boxes = [
  { title: "Standards", kind: "standard" },
  { title: "Methods", kind: "method" },
] as const

const kindNames = { standard: "Standard", method: "Method" }

function Rows({
  entries,
  onOpen,
}: {
  entries: readonly Standard[]
  onOpen: (key: string) => void
}) {
  return (
    <ul>
      {entries.map((entry) => (
        <li key={entry.key}>
          <Row entry={entry} onOpen={() => onOpen(entry.key)} />
        </li>
      ))}
    </ul>
  )
}

function Row({ entry, onOpen }: { entry: Standard; onOpen: () => void }) {
  return (
    <button
      type="button"
      data-entry={entry.key}
      onClick={onOpen}
      className="look-pick look-pick-coded"
    >
      <span className="look-pick-code">{entry.code}</span>
      <span className="look-pick-name min-w-0 flex-1 [overflow-wrap:anywhere]">
        {entry.name}
      </span>
      {isPlaceholder(entry) && <span className="status-chip">Placeholder</span>}
      <span className="look-pick-kind">{kindNames[entry.kind]}</span>
    </button>
  )
}

// The search, what to show and the entries found. Only the entries scroll.
export function StandardsList({
  entries,
  own,
  search,
  show,
  focusKey,
  scrollRef,
  onSearch,
  onShow,
  onOpen,
  onTryAgain,
}: {
  entries: readonly Standard[]
  // Those of the open page's workspace, in a box above the others.
  own?: OwnStandards
  search: string
  show: Show
  // The entry the person comes back from. Left out, the search has the focus.
  focusKey?: string
  // How far the list is scrolled, kept while an entry is open.
  scrollRef: RefObject<number>
  onSearch: (search: string) => void
  onShow: (show: Show) => void
  onOpen: (key: string) => void
  onTryAgain?: () => void
}) {
  const box = useRef<HTMLInputElement>(null)
  const list = useRef<HTMLDivElement>(null)
  const found = findStandards(entries, search, show)
  const foundOwn = findStandards(own?.entries ?? [], search, show)
  const count = found.length + foundOwn.length
  // Nothing was read yet, so nobody can say that nothing fits.
  const isLoading = own?.state === "reading" && own.entries.length === 0

  // As it opens: where it was scrolled to, then the row or the search.
  const opened = useRef({ focusKey, scrollRef })

  useEffect(() => {
    const { focusKey: key, scrollRef: kept } = opened.current

    if (list.current) {
      list.current.scrollTop = kept.current
    }

    const row =
      key !== undefined &&
      list.current?.querySelector<HTMLElement>(`[data-entry="${key}"]`)

    ;(row || box.current)?.focus({ preventScroll: true })
  }, [])

  // Another result starts at its top.
  function toTop() {
    list.current?.scrollTo({ top: 0 })
  }

  return (
    <>
      <div className="look-drawer-tools">
        <div role="search" className="relative min-w-0 flex-1 basis-60">
          <MagnifyingGlassIcon
            aria-hidden
            className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground"
          />
          <Input
            ref={box}
            type="search"
            aria-label="Search standards and methods"
            placeholder="Such as ISO 12100 or guards"
            autoComplete="off"
            value={search}
            onChange={(event) => {
              onSearch(event.target.value)
              toTop()
            }}
            className="pl-9"
          />
        </div>
        <SegmentedChoice
          label="Show"
          value={show}
          choices={choices}
          onChange={(value) => {
            const next = showOptions.find((option) => option === value)

            // Empty when the chosen one is pressed again.
            if (next) {
              onShow(next)
              toTop()
            }
          }}
        />
        <p
          role="status"
          className="ml-auto text-[0.8125rem] text-muted-foreground tabular-nums"
        >
          {count === 1 ? "1 entry" : `${count} entries`}
        </p>
      </div>
      <div
        ref={list}
        data-standards-list
        onScroll={(event) => {
          scrollRef.current = event.currentTarget.scrollTop
        }}
        className="look-drawer-body"
      >
        {own && (
          <OwnBox
            name={own.name}
            count={foundOwn.length}
            state={isLoading ? "loading" : own.state}
            onTryAgain={onTryAgain}
          >
            {foundOwn.length > 0 && <Rows entries={foundOwn} onOpen={onOpen} />}
          </OwnBox>
        )}
        {boxes.map(({ title, kind }) => {
          const rows = found.filter((entry) => entry.kind === kind)

          return (
            rows.length > 0 && (
              <LookBlock
                key={kind}
                title={title}
                count={rows.length}
                className="shrink-0"
              >
                <Rows entries={rows} onOpen={onOpen} />
              </LookBlock>
            )
          )
        })}
        {count === 0 && !isLoading && (
          <EmptyState
            drawing="bracket"
            title="Nothing fits this search"
            action={
              <Button
                variant="outline"
                onClick={() => {
                  onSearch("")
                  onShow("All")
                  box.current?.focus()
                }}
              >
                Clear search
              </Button>
            }
          />
        )}
      </div>
    </>
  )
}
