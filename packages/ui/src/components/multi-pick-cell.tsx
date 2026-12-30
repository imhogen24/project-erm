"use client"

import { CaretDownIcon, MagnifyingGlassIcon } from "@phosphor-icons/react"
import Link from "next/link"
import { useState } from "react"

import { EmptyState } from "@imhogen/ui/components/empty-state"
import { PdfPreviewField } from "@imhogen/ui/components/pdf-preview-field"
import { usePickStyle } from "@imhogen/ui/components/record-app"
import { Checkbox } from "@imhogen/ui/components/ui/checkbox"
import { Input } from "@imhogen/ui/components/ui/input"
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@imhogen/ui/components/ui/popover"
import {
  idOfOption,
  joinPicks,
  pickName,
  pickPreviewKey,
  picksOf,
} from "@imhogen/engine/fields/multi-pick"
import type { Column, Field } from "@imhogen/engine/tools/define-tool"
import { holdsEveryWord } from "@imhogen/ui/lib/search-options"

type Props = {
  // The table the cell is in, or "" for a field of its own.
  table: string
  column: Extract<Column | Field, { type: "select" }>
  id: string
  value: string
  onChange: (value: string) => void
  disabled: boolean
  invalid: boolean
  describedBy?: string
}

// A table cell that holds several picks (`multiple`), such as P1.6's
// Source Requirement. Choose opens the options as checkbox tiles. The picks
// show as their IDs; an ID of another tool's rows opens that tool as a PDF,
// on a locked record too, or in an app without PDFs reads as text. A pick with a link
// of its own (`optionLinks`), such as a part of approved work, opens where it is from.
export function MultiPickCell({
  table,
  column,
  id,
  value,
  onChange,
  disabled,
  invalid,
  describedBy,
}: Props) {
  const described = "optionsFrom" in column && Array.isArray(column.optionsFrom)
  const picks = picksOf(value)
  const { withoutPdf, mayGo } = usePickStyle()
  const [search, setSearch] = useState("")

  // An option only the app sets, such as SUP on Academy's P2.8, is no choice.
  const choices = column.options.filter(
    (option) => !column.systemOptions?.includes(option)
  )

  const valueOf = (option: string) => (described ? idOfOption(option) : option)

  const known = column.options.map(valueOf)

  // Picked rows of another tool that were removed since.
  const gone =
    column.optionsFromWork || (described && mayGo)
      ? picks.filter((each) => !known.includes(each))
      : []

  const most = column.mostPicks
  const isFull = most !== undefined && picks.length - gone.length >= most
  const listed = [...gone, ...choices]

  const found = column.searchable
    ? listed.filter((option) =>
        holdsEveryWord(pickName(column, option), search)
      )
    : listed

  function toggle(option: string, on: boolean) {
    const picked = valueOf(option)

    // Kept in the order of the options, so the cell reads the same way
    // whichever was picked first. A saved pick no longer among them, such
    // as someone who no longer holds the role, stays after them.
    const next = [
      ...known.filter((each) => (each === picked ? on : picks.includes(each))),
      ...picks.filter(
        (each) =>
          !known.includes(each) &&
          // One that is gone gives way to another, or is taken off itself.
          !(gone.includes(each) && (on || each === picked))
      ),
    ]

    onChange(joinPicks(next))
  }

  return (
    <div data-slot="multi-pick" className="flex flex-col gap-2">
      {picks.length > 0 && (
        <ul
          // Whole names are read one under the other.
          className={
            column.showsNames ? "flex flex-col gap-1" : "flex flex-wrap gap-2"
          }
          aria-label={`${column.label} picked`}
        >
          {picks.map((pick) => {
            const option = described
              ? column.options.find((each) => idOfOption(each) === pick)
              : undefined

            const label = option ?? pickName(column, pick)
            const link = column.optionLinks?.[pick]
            const text = column.showsNames ? label : pick

            // The cell shows the ID alone, such as ER-001, so it stays in
            // its column; the whole option shows on hover.
            return (
              <li key={pick} title={label === text ? undefined : label}>
                {described && !withoutPdf ? (
                  <PdfPreviewField
                    id={`${id}-${pick}`}
                    text={pick}
                    field={{
                      key: pickPreviewKey(table, column.key, pick),
                      label: pick,
                    }}
                  />
                ) : link ? (
                  <span className="text-base break-words">
                    <Link
                      href={link.href}
                      className="text-foreground underline underline-offset-4"
                    >
                      {text}
                    </Link>
                    <span className="text-sm text-muted-foreground">
                      , {link.note}
                    </span>
                  </span>
                ) : (
                  <span
                    className={
                      gone.includes(pick) && column.optionsFromWork
                        ? "text-base text-destructive"
                        : "text-base text-foreground"
                    }
                  >
                    {text}
                  </span>
                )}
              </li>
            )
          })}
        </ul>
      )}
      {!disabled && (
        <Popover onOpenChange={() => setSearch("")}>
          <PopoverTrigger asChild>
            {/* Drawn as a pick list (.select-trigger), so it looks like the
                pick lists beside it. */}
            <button
              id={id}
              type="button"
              // A field's picks stay as they are in a form someone only
              // reads (its fieldset is disabled).
              className="select-trigger in-[fieldset:disabled]:hidden"
              data-placeholder={picks.length === 0 ? "" : undefined}
              data-invalid={invalid || undefined}
              aria-describedby={describedBy}
            >
              {picks.length > 0 ? "Change" : "Choose"}
              <CaretDownIcon aria-hidden className="select-caret" />
            </button>
          </PopoverTrigger>
          <PopoverContent
            align="start"
            className="flex max-h-[min(24rem,var(--radix-popover-content-available-height))] w-[min(32rem,calc(100vw-2rem))] flex-col gap-2 p-2"
          >
            {column.searchable && listed.length > 0 && (
              <div className="relative shrink-0">
                <MagnifyingGlassIcon
                  aria-hidden
                  className="absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground"
                />
                <Input
                  type="search"
                  value={search}
                  onChange={(event) => setSearch(event.target.value)}
                  // Enter would submit the form around it.
                  onKeyDown={(event) => {
                    if (event.key === "Enter") event.preventDefault()
                  }}
                  aria-label={`Search ${column.label}`}
                  className="h-10 pl-9 text-sm md:text-sm"
                />
              </div>
            )}
            {most !== undefined && listed.length > 0 && (
              <p
                role="status"
                className="shrink-0 px-1 text-sm text-muted-foreground"
              >
                {picks.length - gone.length} of {most} picked
              </p>
            )}
            {listed.length === 0 ? (
              <EmptyState size="inline" title="None" />
            ) : found.length === 0 ? (
              <EmptyState
                size="inline"
                drawing="bracket"
                title="Nothing fits"
                description="Try other words."
              />
            ) : (
              <div
                role="group"
                aria-label={column.label}
                className="-m-1 flex min-h-0 flex-col gap-2 overflow-y-auto p-1"
              >
                {found.map((option) => {
                  const isPicked = picks.includes(valueOf(option))
                  const name = pickName(column, option)

                  return (
                    <label
                      key={option}
                      className="tile-choice shrink-0 items-start p-3"
                    >
                      <Checkbox
                        checked={isPicked}
                        disabled={isFull && !isPicked}
                        onCheckedChange={(on) => toggle(option, on === true)}
                        aria-label={name}
                        className="mt-0.5"
                      />
                      <span className="min-w-0 text-sm break-words">
                        {name}
                      </span>
                    </label>
                  )
                })}
              </div>
            )}
          </PopoverContent>
        </Popover>
      )}
      {disabled && picks.length === 0 && (
        <span className="text-base text-muted-foreground">-</span>
      )}
    </div>
  )
}
