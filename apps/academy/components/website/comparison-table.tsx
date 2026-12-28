"use client"

import { CheckIcon, LockSimpleIcon } from "@phosphor-icons/react"
import { useState, type CSSProperties, type ReactNode } from "react"

import { SegmentedChoice } from "@imhogen/ui/components/segmented-choice"
import { cn } from "@imhogen/ui/lib/utils"
import { ComingSoon } from "@/components/website/coming-soon"
import { COMING_SOON, YES, type Comparison } from "@/lib/comparison"

// Steps that follow each other, a small lock between two.
function Steps({ steps }: { steps: string[] }) {
  return (
    <ol className="flex flex-col">
      {steps.map((step, index) => (
        <li key={step} className="flex flex-col">
          {index > 0 && (
            <span
              role="img"
              aria-label="Your supervisor approves"
              className="flex w-3.5 flex-col items-center py-1 text-muted-foreground"
            >
              <span className="h-1.5 w-px bg-foreground/30" />
              <LockSimpleIcon weight="fill" className="my-0.5 size-3.5" />
              <span className="h-1.5 w-px bg-foreground/30" />
            </span>
          )}
          <span>{step}</span>
        </li>
      ))}
    </ol>
  )
}

function Value({ value }: { value: string | string[] }) {
  if (Array.isArray(value)) {
    return <Steps steps={value} />
  }

  return value === YES ? (
    <span className="flex items-center gap-1.5">
      <CheckIcon aria-hidden weight="bold" className="size-3.5 text-primary" />
      {value}
    </span>
  ) : (
    <span className="tabular-nums">{value}</span>
  )
}

const WITH_MARK = "flex flex-wrap items-center gap-x-2 gap-y-1"

// A few things side by side, such as the routes, with a column for each. In a box
// narrower than 48rem, as on a phone, it shows one of them at a time, with a switch over
// it, whose options stand closer in a box too narrow for them, as at 320px. It never
// scrolls sideways.
export function ComparisonTable({
  label,
  compares,
  comparison: { columns, rows },
  actions = {},
  startsOn,
  inBox = false,
}: {
  label: string
  // What a column is, such as "Route".
  compares: string
  comparison: Comparison
  // Under a column's name, by its key.
  actions?: Partial<Record<string, ReactNode>>
  // The key of the column a narrow box shows first. The first one when left out.
  startsOn?: string
  // Inside a TableBox, whose frame it then shares.
  inBox?: boolean
}) {
  const [active, setActive] = useState(() =>
    Math.max(
      columns.findIndex(({ key }) => key === startsOn),
      0
    )
  )

  // SAFETY: React hands a custom property to the DOM untouched; CSSProperties only
  // leaves it out of its list of known names.
  const template = {
    "--template": `minmax(8rem, 11rem) repeat(${columns.length}, minmax(0, 1fr))`,
  } as CSSProperties

  const shown = (index: number) => (index === active ? "flex" : "hidden")

  const CELL =
    "min-w-0 flex-col gap-1.5 @3xl:flex @3xl:border-l @3xl:border-foreground/20 @3xl:px-4 @3xl:py-3"

  return (
    <div className="@container flex flex-col gap-4">
      <div
        className={cn(
          "@3xl:hidden @max-[20.75rem]:[&_.segmented]:gap-0! [&_.segmented-item]:min-w-0! [&_.segmented-item]:px-2.5! @max-[20.75rem]:[&_.segmented-item]:px-1!",
          inBox && "px-4 pt-4"
        )}
      >
        <SegmentedChoice
          label={`${compares} to show`}
          value={columns[active]!.shortName}
          choices={columns.map(({ shortName }) => ({ value: shortName }))}
          onChange={(value) => {
            const index = columns.findIndex(
              ({ shortName }) => shortName === value
            )

            // One is always chosen: pressing it again gives an empty value.
            if (index !== -1) {
              setActive(index)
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
          className="column-header-row border-b border-foreground/20 p-4 @3xl:grid @3xl:grid-cols-subgrid @3xl:p-0"
        >
          <div role="columnheader" className="hidden px-4 py-3 @3xl:block">
            {compares}
          </div>
          {columns.map(({ key, name, isComing }, index) => (
            <div
              key={key}
              role="columnheader"
              aria-label={isComing ? `${name}, ${COMING_SOON}` : name}
              className={cn(shown(index), CELL, "items-start text-base")}
            >
              <span className={WITH_MARK}>
                {name}
                {isComing && <ComingSoon />}
              </span>
              {actions[key]}
            </div>
          ))}
        </div>
        {rows.map((row) => {
          const rowName = (
            <>
              {row.name}
              {row.isComing && <ComingSoon />}
            </>
          )

          return (
            <div
              key={row.name}
              role="row"
              className="p-4 not-last:border-b not-last:border-foreground/20 @3xl:grid @3xl:grid-cols-subgrid @3xl:p-0"
            >
              <div
                role="rowheader"
                className="hidden px-4 py-3 text-sm font-medium @3xl:block"
              >
                <span className={WITH_MARK}>{rowName}</span>
              </div>
              {columns.map(({ key }, index) => (
                <div
                  key={key}
                  role="cell"
                  className={cn(shown(index), CELL, "text-sm")}
                >
                  <span
                    className={cn(
                      WITH_MARK,
                      "text-xs text-muted-foreground @3xl:hidden"
                    )}
                  >
                    {rowName}
                  </span>
                  <Value value={row.cells[index]!} />
                </div>
              ))}
            </div>
          )
        })}
      </div>
    </div>
  )
}
