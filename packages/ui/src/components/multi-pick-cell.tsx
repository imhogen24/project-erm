"use client"

import { CaretDownIcon } from "@phosphor-icons/react"

import { EmptyState } from "@imhogen/ui/components/empty-state"
import { PdfPreviewField } from "@imhogen/ui/components/pdf-preview-field"
import { usePickStyle } from "@imhogen/ui/components/record-app"
import { Checkbox } from "@imhogen/ui/components/ui/checkbox"
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@imhogen/ui/components/ui/popover"
import {
  idOfOption,
  joinPicks,
  pickPreviewKey,
  picksOf,
} from "@imhogen/engine/fields/multi-pick"
import type { Column, Field } from "@imhogen/engine/tools/define-tool"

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
// on a locked record too, or in an app without PDFs reads as text.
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

  // An option only the app sets, such as SUP on Academy's P2.8, is no choice.
  const choices = column.options.filter(
    (option) => !column.systemOptions?.includes(option)
  )

  const valueOf = (option: string) => (described ? idOfOption(option) : option)

  const known = column.options.map(valueOf)

  // Picked rows of another tool that were removed since.
  const gone =
    described && mayGo ? picks.filter((each) => !known.includes(each)) : []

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
    <div className="flex flex-col gap-2">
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

            const label = option ?? column.optionNames?.[pick] ?? pick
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
                ) : (
                  <span className="text-base text-foreground">{text}</span>
                )}
              </li>
            )
          })}
        </ul>
      )}
      {!disabled && (
        <Popover>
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
            className="max-h-96 w-[min(32rem,calc(100vw-2rem))] overflow-y-auto p-2"
          >
            {choices.length === 0 && gone.length === 0 ? (
              <EmptyState size="inline" title="None" />
            ) : (
              <div
                role="group"
                aria-label={column.label}
                className="flex flex-col gap-2"
              >
                {[...gone, ...choices].map((option) => (
                  <label key={option} className="tile-choice items-start p-3">
                    <Checkbox
                      checked={picks.includes(valueOf(option))}
                      onCheckedChange={(on) => toggle(option, on === true)}
                      aria-label={column.optionNames?.[option] ?? option}
                      className="mt-0.5"
                    />
                    <span className="text-sm">
                      {column.optionNames?.[option] ?? option}
                    </span>
                  </label>
                ))}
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
