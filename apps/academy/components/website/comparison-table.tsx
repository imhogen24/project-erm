"use client"

import { CheckIcon } from "@phosphor-icons/react"
import { useState, type CSSProperties, type ReactNode } from "react"

import { SegmentedChoice } from "@imhogen/ui/components/segmented-choice"
import { cn } from "@imhogen/ui/lib/utils"
import {
  columnToShow,
  NO,
  rowGroups,
  YES,
  type ComparedRow,
  type Comparison,
} from "@/lib/comparison"

// One sign, never two: a tick, a quiet short line, or the number or word itself. A screen
// reader hears the tick and the line as words.
function Value({ value }: { value: string }) {
  if (value !== YES && value !== NO) {
    return <span className="text-balance tabular-nums">{value}</span>
  }

  return (
    <span className="flex h-5 items-center">
      {value === YES ? (
        <CheckIcon
          aria-hidden
          weight="bold"
          className="size-3.5 text-primary"
        />
      ) : (
        <span aria-hidden className="h-px w-2.5 bg-muted-foreground/60" />
      )}
      <span className="sr-only">{value}</span>
    </span>
  )
}

// A few things side by side, such as the plans, with a column for each. In a box
// narrower than 48rem, as on a phone, it shows one of them at a time, with a switch over
// it, whose options stand closer in a box too narrow for them, as at 320px. It never
// scrolls sideways. In groups, as on /plans, each has a small heading, and the switch has the
// full names and takes the place of the header.
export function ComparisonTable({
  label,
  compares,
  comparison: { columns, rows },
  actions = {},
  startsOn,
  inBox = false,
  isGrouped = false,
}: {
  label: string
  // What a column is, such as "Plan".
  compares: string
  comparison: Comparison
  // Under a column's name, by its key.
  actions?: Partial<Record<string, ReactNode>>
  // The key of the column a narrow box shows first. The first one when left out.
  startsOn?: string
  // Inside a TableBox, whose frame it then shares.
  inBox?: boolean
  isGrouped?: boolean
}) {
  const [chosen, setChosen] = useState<string>()

  const active = columnToShow(columns, chosen, startsOn)

  const nameOnSwitch = ({ name, shortName }: (typeof columns)[number]) =>
    isGrouped ? name : shortName

  // SAFETY: React hands a custom property to the DOM untouched; CSSProperties only
  // leaves it out of its list of known names.
  const template = {
    "--columns": columns.length,
    "--template": `minmax(8rem, 11rem) repeat(${columns.length}, minmax(0, 1fr))`,
  } as CSSProperties

  const shown = (index: number) => (index === active ? "flex" : "hidden")

  const CELL =
    "min-w-0 flex-col gap-1.5 @3xl:flex @3xl:border-l @3xl:border-foreground/20 @3xl:px-4 @3xl:py-3"

  const drawRow = (row: ComparedRow) => (
    <div
      key={row.name}
      role="row"
      className="p-4 not-last:border-b not-last:border-foreground/20 @3xl:grid @3xl:grid-cols-subgrid @3xl:p-0"
    >
      <div
        role="rowheader"
        className="hidden px-4 py-3 text-sm font-medium @3xl:block"
      >
        {row.name}
      </div>
      {columns.map(({ key }, index) => (
        <div
          key={key}
          role="cell"
          className={cn(shown(index), CELL, "text-sm")}
        >
          <span className="text-xs text-muted-foreground @3xl:hidden">
            {row.name}
          </span>
          <Value value={row.cells[index]!} />
        </div>
      ))}
    </div>
  )

  return (
    <div className={cn("@container flex flex-col", !isGrouped && "gap-4")}>
      <div
        className={cn(
          "comparison-switch @3xl:hidden",
          !isGrouped &&
            "@max-[20.75rem]:[&_.segmented]:gap-0! [&_.segmented-item]:min-w-0! [&_.segmented-item]:px-2.5! @max-[20.75rem]:[&_.segmented-item]:px-1!",
          inBox && "px-4 pt-4"
        )}
      >
        <SegmentedChoice
          label={`${compares} to show`}
          value={nameOnSwitch(columns[active]!)}
          choices={columns.map((column) => ({ value: nameOnSwitch(column) }))}
          onChange={(value) => {
            const picked = columns.find(
              (column) => nameOnSwitch(column) === value
            )

            // One is always chosen: pressing it again gives an empty value.
            if (picked) {
              setChosen(picked.key)
            }
          }}
        />
      </div>
      <div
        role="table"
        aria-label={label}
        style={template}
        className={cn(
          "flex flex-col border-foreground/20 @3xl:grid @3xl:grid-cols-[var(--template)] @3xl:*:col-span-full",
          inBox ? "border-t @3xl:border-t-0" : "border"
        )}
      >
        <div
          role="row"
          className={cn(
            "column-header-row comparison-head border-b border-foreground/20 p-4 @3xl:grid @3xl:grid-cols-subgrid @3xl:p-0",
            isGrouped && "@max-3xl:sr-only"
          )}
        >
          <div role="columnheader" className="hidden px-4 py-3 @3xl:block">
            {compares}
          </div>
          {columns.map(({ key, name }, index) => (
            <div
              key={key}
              role="columnheader"
              aria-label={name}
              className={cn(shown(index), CELL, "items-start text-base")}
            >
              <span>{name}</span>
              {actions[key]}
            </div>
          ))}
        </div>
        {isGrouped
          ? rowGroups(rows).map((group) => (
              <div
                key={group.name}
                role="rowgroup"
                aria-label={group.name}
                className="comparison-group @3xl:grid @3xl:grid-cols-subgrid @3xl:*:col-span-full"
              >
                <div
                  role="row"
                  className="border-b border-foreground/20 p-4 @3xl:p-0"
                >
                  <div role="rowheader">
                    <h3 className="look-body look-name">{group.name}</h3>
                  </div>
                </div>
                {group.rows.map(drawRow)}
              </div>
            ))
          : rows.map(drawRow)}
      </div>
    </div>
  )
}
