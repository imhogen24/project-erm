"use client"

import {
  ArrowDownIcon,
  ArrowUpIcon,
  PlusIcon,
  TrashIcon,
} from "@phosphor-icons/react"
import type { CSSProperties, ReactNode } from "react"
import { z } from "zod"

import {
  FieldControl,
  flagsOf,
  isSignature,
  signatureText,
  textOf,
  type RawCell,
  type RawRow,
} from "@imhogen/ui/components/field-control"
import { CopyButton } from "@imhogen/ui/components/copy-button"
import { DrawingField } from "@imhogen/ui/components/drawing-field"
import { EmptyState } from "@imhogen/ui/components/empty-state"
import { FileCell } from "@imhogen/ui/components/file-cell"
import { ListCell } from "@imhogen/ui/components/list-cell"
import { MultiPickCell } from "@imhogen/ui/components/multi-pick-cell"
import {
  PdfPreviewField,
  usePreviews,
} from "@imhogen/ui/components/pdf-preview-field"
import {
  RowCommentButton,
  useRowComments,
} from "@imhogen/ui/components/row-comments"
import { ActionButton } from "@imhogen/ui/components/sheet-actions"
import { Button } from "@imhogen/ui/components/ui/button"
import { TextCell } from "@imhogen/ui/components/text-cell"
import {
  RadioGroup,
  RadioGroupItem,
} from "@imhogen/ui/components/ui/radio-group"
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@imhogen/ui/components/ui/alert-dialog"
import { useFileAddress, useOwnParts } from "@imhogen/ui/components/record-app"
import { useRef, useState } from "react"
import {
  readOnlyLayout,
  tableLayout,
  usesReadOnlyLayout,
} from "@imhogen/ui/lib/column-widths"
import { drawingOfText } from "@imhogen/engine/fields/drawing-value"
import { firstWordOf } from "@imhogen/engine/fields/emphasis"
import { headingOf } from "@imhogen/ui/lib/headings"
import { namedRows, rowKeyColumn } from "@imhogen/engine/fields/comment-rows"
import { drawingOfSignature } from "@imhogen/engine/fields/on-site-signature"
import { shownDay } from "@imhogen/engine/fields/shown-day"
import { shownTime } from "@imhogen/engine/fields/shown-time"
import {
  amountOf,
  countsDays,
  daysText,
} from "@imhogen/engine/fields/computed-columns"
import {
  keptRowPicks,
  rowOptionsAt,
  rowPickOptions,
  withoutRow,
} from "@imhogen/engine/fields/row-options"
import {
  fixedValue,
  newRow,
  rowNumber,
} from "@imhogen/engine/fields/fixed-rows"
import {
  isKept,
  keptColumnsOf,
  shownIds,
  waitingId,
} from "@imhogen/engine/fields/kept-ids"
import {
  cellLabel,
  isSystemCell,
  isUsed,
  isWarningText,
  toneOf,
} from "@imhogen/engine/fields/used-cells"
import { isUnneededCell } from "@imhogen/engine/fields/unneeded-rows"
import {
  previewCellKey,
  previewKeyAt,
  rowPreviewsOf,
} from "@imhogen/engine/fields/pdf-preview"
import {
  fillText,
  placeholdersIn,
  type Fills,
} from "@imhogen/engine/tools/placeholders"
import { holdsAnswer } from "@imhogen/engine/fields/locked-columns"
import { idOfOption, picksOf } from "@imhogen/engine/fields/multi-pick"
import { startedValue } from "@imhogen/ui/lib/starts-from"
import type { Column, TableField } from "@imhogen/engine/tools/define-tool"
import type { FieldError as ToolFieldError } from "@imhogen/engine/records/validate"
import type { TableRow } from "@imhogen/engine/fields/values"

type Props = {
  field: TableField
  rows: RawRow[]
  // The rows with their system cells worked out, such as a row's total.
  computed?: RawRow[]
  onChange: (rows: RawRow[]) => void
  // What the [bracketed] names of fixed text are filled in with.
  fills?: Fills
  // Only the errors that name a row of this table.
  errors: ToolFieldError[]
  // The saved record, so a stored file link can be opened through it.
  recordId?: string
  // The person may not change the table. Its PDF previews still open, so the
  // inputs are disabled here rather than by the box around the table.
  disabled?: boolean
  // The saved row behind each row while that row is as saved, else
  // nothing. A row's signature, such as a technician's on D8.3 or a D8.1
  // task's sign-off, is written only by the server, so it shows from here,
  // and only on a row not changed since: the rows being typed hold the copy
  // the form opened with.
  saved?: readonly (TableRow | undefined)[]
  // The rows' signatures this person may give now, each their own, such as
  // a technician's row of D8.3, and what Sign does. Sign stays usable on a
  // record the person only reads.
  signable?: readonly { row: number; column: string }[]
  onSign?: (row: number, column: string) => void
  // The highest number given so far in a column that keeps its IDs.
  lastNumber?: number
  // Set while something is being sent, so Sign is not pressed twice.
  pending?: boolean
  // Put before every HTML id (ToolForm).
  idPrefix?: string
  // The columns nobody may change now (`lockedWhile`), such as Academy's test results
  // while the machine is on hold. Their cells read as what they hold, and a row with an
  // answer in one stays.
  locked?: readonly Column[]
  // Nobody has typed anything yet that the table could be about, so a summary the app
  // works out (`readOnly` with fixed rows) has no red row on it yet.
  quiet?: boolean
}

const readOnlyTypes = ["instruction", "staticList", "signature"]

// A text cell the person types in opens a pop-up to type in (TextCell), so a
// long answer never makes its row tall. A value the app fills stays as it is.
function opensInPopUp(column: Column) {
  return (
    (column.type === "text" || column.type === "longText") &&
    !column.systemFilled &&
    !column.inherited
  )
}

// Short inputs share a line on a phone. Long ones take the whole line.
const wideTypes = ["text", "longText", "email", "fileLink", "select"]

function vars(values: Record<string, number | string>): CSSProperties {
  // SAFETY: React hands custom properties such as --table-columns to the DOM untouched;
  // CSSProperties only leaves them out of its list of known names.
  return values as CSSProperties
}

const money = new Intl.NumberFormat("en-US", {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
})

// A cell as a number or text an amount is read from: anything else holds none.
const cellAmount = z.union([z.number(), z.string()]).optional().catch(undefined)

// What a column adds up to. A cell the sums show as text, such as a
// row's "15 Days", counts as its number.
function sumOf(rows: RawRow[], key: string) {
  return rows.reduce((total, row) => {
    const amount = amountOf(cellAmount.parse(row[key]))

    return amount === undefined ? total : total + amount
  }, 0)
}

// A table of fewer columns than this fits a phone as cards (`keepsTables`).
const KEPT_COLUMNS = 5

// The widest the first column is on a phone, in rem.
const NARROW_FIRST = 8.5

const withNarrowFirst = (tracks: string) =>
  tracks.replace(
    /^(?:minmax\(([\d.]+)rem,[^)]*\)|([\d.]+)rem)/,
    (_, least?: string, width?: string) =>
      `${Math.min(Number(least ?? width), NARROW_FIRST)}rem`
  )

// The box a table scrolls in. Where an app keeps its tables (`keepsTables`), one with
// many columns stays a table on a phone: its first column stays in view while the
// others scroll under it, so that column takes no more than it must.
function TableScroll({
  asCards,
  className,
  columns,
  layout,
  children,
}: {
  asCards: boolean
  className: string
  columns: number
  layout: { columns: string; least: string }
  children: ReactNode
}) {
  const { keepsTables } = useOwnParts()

  const table = (
    <div
      data-slot="table-editor"
      data-cards={asCards || undefined}
      className={className}
    >
      {children}
    </div>
  )

  if (!keepsTables || asCards || columns < KEPT_COLUMNS) {
    return table
  }

  return (
    <div data-slot="table-frame" className="max-md:overflow-x-auto">
      <div
        style={vars({
          "--table-least": layout.least,
          "--table-columns-narrow": withNarrowFirst(layout.columns),
        })}
        className="@container max-md:min-w-[max(28rem,var(--table-least))]"
      >
        {table}
      </div>
    </div>
  )
}

// Wide, each column is as wide as what it holds (--table-columns, from
// tableLayout): a serial number narrow, long text wide. When the columns
// need more than the box, the table keeps its least width (--table-least)
// and scrolls sideways in its own box, never squeezing a column.
const rowGrid =
  "grid-cols-2 gap-3 @md:grid-cols-[var(--table-columns)] @md:gap-0"

// A cell of a row that stays a card: its label, its answer and its message are on the
// lines of the cells beside it, so the boxes line up when only one label wraps.
const cardCell =
  "row-span-3 mt-2 grid grid-rows-subgrid gap-y-1 *:first:self-end min-w-0"

// A table is one set of inputs. Wide, it is a grid with shared borders. Narrow,
// each row becomes a card, so nothing scrolls sideways.
export function TableEditor({
  field,
  rows: typed,
  computed = [],
  onChange,
  fills = {},
  errors,
  recordId,
  disabled = false,
  saved = [],
  signable = [],
  onSign,
  lastNumber = 0,
  pending = false,
  idPrefix = "",
  locked: lockedColumns = [],
  quiet = false,
}: Props) {
  const own = useOwnParts()
  const fileAddress = useFileAddress()
  const columns = field.columns
  const box = useRef<HTMLDivElement>(null)

  // The ID each row shows in a column that keeps them, such as LP-004.
  const [kept] = keptColumnsOf([field])
  const ids = kept ? shownIds(kept, typed, lastNumber) : []
  const [removing, setRemoving] = useState<number | null>(null)
  // What the question names, kept while it closes.
  const [asked, setAsked] = useState({ row: 0, name: "this row" })

  const removingRow =
    removing !== null && removing < typed.length ? removing : null

  // What a system cell shows comes from the sums; what is typed is kept.
  // A table the app fills in whole (`systemFilled` and `readOnly`) takes its
  // live rows when none are saved in the record.
  const rows =
    field.systemFilled && field.readOnly && typed.length === 0
      ? computed
      : typed.map((row, index) => ({
          ...row,
          ...Object.fromEntries(
            columns.flatMap((column) =>
              isSystemCell(column, row) &&
              computed[index]?.[column.key] !== undefined
                ? [[column.key, computed[index][column.key]]]
                : []
            )
          ),
        }))

  const fixed = field.prefilledRows !== undefined

  // Rows labelled in the first column, and every row that cannot be removed:
  // those and the fixed rows of several columns.
  const labelledCount = field.lockedRows?.length ?? 0

  // Rows the table started on from another tool, such as P3b.2's evoked
  // functions from P3b.1, stay too, and their `locked` cells read as set.
  const keptCount = field.keptRows?.count ?? 0

  const lockedCount = Math.max(
    labelledCount,
    field.fixedRows?.length ?? 0,
    keptCount
  )

  const isKeptCell = (rowIndex: number, key: string) =>
    rowIndex < keptCount && field.keptRows?.locked.includes(key) === true

  // A row the person added can be removed. Its Remove button sits inside the
  // last cell, so the table has no empty column at the right.
  const shownOnly = field.readOnly === true

  // Rows read from another tool's table, such as D3.2's schedule from
  // D3.1's: the person writes their cells, but adds and removes none. With
  // `addRows`, such as D4.7's attendees, rows the person adds follow them:
  // each holds no key, and its system columns are typed.
  const sourced = field.rowsFrom !== undefined
  const addable = field.rowsFrom?.addRows === true
  const keyedBy = field.rowsFrom?.keyedBy

  const isSourcedRow = (rowIndex: number) =>
    sourced &&
    (!addable ||
      (keyedBy !== undefined && Boolean(textOf(typed[rowIndex]?.[keyedBy]))))

  const previews = usePreviews()

  // A row whose document the project does not need, such as D2.13's
  // negotiation notes after the draft was accepted as it was: its choices
  // read Not needed, and submitting passes it by.
  const notNeeded = (rowIndex: number) =>
    field.columns.some(
      (column) =>
        column.type === "pdfPreview" &&
        previews[previewCellKey(field.key, rowIndex, column.key)]?.status ===
          "notNeeded"
    )

  const canRemove = (rowIndex: number) =>
    !fixed &&
    !field.onlyFixedRows &&
    !isSourcedRow(rowIndex) &&
    !shownOnly &&
    !disabled &&
    rowIndex >= lockedCount &&
    !holdsAnswer(lockedColumns, typed[rowIndex] ?? {}) &&
    (own.mayRemoveRow?.(field.key, typed[rowIndex] ?? {}) ?? true)

  // Some row can be removed: wide, the Remove buttons get a narrow column of
  // their own at the right, so every row's fields line up. A table whose rows
  // all stay has no such column.
  const growable =
    !field.pickOne &&
    !field.onlyFixedRows &&
    rows.some((_, index) => canRemove(index))

  // A total of working days, such as D4.8's TOTAL PROJECT DURATION, reads
  // in days; any other total is money.
  const total = field.subtotal
    ? {
        column: field.subtotal,
        text: countsDays(
          columns.find((column) => column.key === field.subtotal)
        )
          ? daysText(sumOf(rows, field.subtotal))
          : money.format(sumOf(rows, field.subtotal)),
      }
    : undefined

  // Picking a row lets go of any other; pressing the picked one again lets go
  // of it, leaving nothing picked.
  function pick(rowIndex: number, key: string, picked: boolean) {
    onChange(
      typed.map((row, index) => ({
        ...row,
        [key]: picked && index === rowIndex,
      }))
    )
  }

  function setCell(rowIndex: number, key: string, value: RawCell) {
    onChange(
      typed.map((row, index) => {
        if (index !== rowIndex) {
          return row
        }

        const next: RawRow = { ...row, [key]: value }

        // A column that follows another in the same row until the person
        // types their own, such as P5a.1's Name following the first
        // function picked.
        for (const column of columns) {
          if (column.startsFrom?.column !== key) {
            continue
          }

          const source = columns.find((each) => each.key === key)
          const options = source?.type === "select" ? source.options : []

          const oldText = z.string().safeParse(row[key])
          const newText = z.string().safeParse(value)

          const currentValue = z
            .union([z.string(), z.number()])
            .safeParse(row[column.key])

          const oldDerived = startedValue(
            column.startsFrom,
            oldText.success ? oldText.data : "",
            options
          )

          const newDerived = startedValue(
            column.startsFrom,
            newText.success ? newText.data : "",
            options
          )

          // A number the start gives, such as D7.3's Quantity, is held as
          // the form holds a typed number: as its text.
          const current = currentValue.success ? String(currentValue.data) : ""

          if (current === "" || current === String(oldDerived)) {
            next[column.key] = String(newDerived)
          }
        }

        // A cell the new choice does not use is emptied, such as Up to once a
        // target is no longer Between two.
        for (const column of columns) {
          if (column.usedWhen?.column === key && !isUsed(column, next)) {
            next[column.key] = ""
          }
        }

        const empty = textOf(value) === ""

        if (empty) {
          const queue = [key]

          while (queue.length > 0) {
            const cleared = queue.shift()

            if (!cleared) continue

            for (const column of columns) {
              const dependsOn =
                "dependsOn" in column ? column.dependsOn : undefined

              if (dependsOn !== cleared) continue

              if (textOf(next[column.key]) === "") continue

              next[column.key] = ""
              queue.push(column.key)
            }
          }
        }

        return next
      })
    )
  }

  // What a fixed row is called: the first value it fixes that is not a PDF
  // preview's tool or a [bracketed] fill, such as "Client Legal Entity Name".
  function rowName(rowIndex: number) {
    const named = columns.find((column) => {
      const text = fixedValue(field, rowIndex, column.key)

      return (
        column.type !== "pdfPreview" &&
        text !== undefined &&
        placeholdersIn(text).length === 0
      )
    })

    return named
      ? fixedValue(field, rowIndex, named.key)
      : `row ${rowIndex + 1}`
  }

  // The row a pop-up names under its title: its fixed name, such as
  // "Material Sourcing", or else its number.
  function rowTitle(rowIndex: number) {
    const id = ids[rowIndex]

    if (id) {
      return id
    }

    const named =
      (field.prefilledRows ?? field.lockedRows)?.[rowIndex] || rowName(rowIndex)

    return !named || named === `row ${rowIndex + 1}`
      ? `Row ${rowIndex + 1}`
      : named
  }

  function cellError(rowIndex: number, key: string) {
    return errors.find(
      (error) => error.row === rowIndex && error.column === key
    )?.message
  }

  // The buttons of the table or of the cards, whichever of the two is on screen.
  const shown = (selector: string) =>
    [...(box.current?.querySelectorAll<HTMLElement>(selector) ?? [])].filter(
      (button) => button.offsetParent !== null
    )

  // Where the keyboard goes on from a row's Remove: the row now in its place, the
  // last row, or Add row.
  function focusFrom(rowIndex: number) {
    const buttons = shown("[data-remove-row]")

    const next =
      buttons.find((each) => Number(each.dataset.removeRow) >= rowIndex) ??
      buttons.at(-1) ??
      shown("[data-add-row]")[0]

    next?.focus()
  }

  function removeRow(rowIndex: number) {
    onChange(withoutRow(columns, typed, rowIndex))
  }

  function askRemove(rowIndex: number) {
    if (field.confirmRemove) {
      setAsked({ row: rowIndex, name: ids[rowIndex] ?? "this row" })
      setRemoving(rowIndex)

      return
    }

    removeRow(rowIndex)
    requestAnimationFrame(() => focusFrom(rowIndex))
  }

  function removeButton(rowIndex: number) {
    return (
      <Button
        type="button"
        variant="secondary"
        size="icon"
        aria-label={`Remove ${ids[rowIndex] ?? `row ${rowIndex + 1}`}`}
        data-remove-row={rowIndex}
        title="Remove this row"
        disabled={disabled}
        className="tile-action size-12 shrink-0"
        onClick={() => askRemove(rowIndex)}
      >
        <TrashIcon aria-hidden className="size-5" />
      </Button>
    )
  }

  // Changes the place of a row and nothing in it. The keyboard stays on the button
  // that was pressed, now in the row's new place, or on the row's other one at the
  // end of the table, where that button is off.
  function moveRow(rowIndex: number, by: -1 | 1) {
    const place = rowIndex + by

    onChange(typed.with(rowIndex, typed[place]!).with(place, typed[rowIndex]!))

    requestAnimationFrame(() => {
      const [up] = shown(`[data-move-up="${place}"]:enabled`)
      const [down] = shown(`[data-move-down="${place}"]:enabled`)
      const next = by === -1 ? (up ?? down) : (down ?? up)

      next?.focus()
    })
  }

  function moveButton(rowIndex: number, by: -1 | 1) {
    const isUp = by === -1
    const Icon = isUp ? ArrowUpIcon : ArrowDownIcon

    return (
      <Button
        type="button"
        variant="secondary"
        size="icon"
        aria-label={`Move ${ids[rowIndex] ?? `row ${rowIndex + 1}`} ${isUp ? "up" : "down"}`}
        data-move-up={isUp ? rowIndex : undefined}
        data-move-down={isUp ? undefined : rowIndex}
        title={isUp ? "Move this row up" : "Move this row down"}
        disabled={rowIndex === (isUp ? 0 : typed.length - 1)}
        className="tile-action size-12 shrink-0"
        onClick={() => moveRow(rowIndex, by)}
      >
        <Icon aria-hidden className="size-5" />
      </Button>
    )
  }

  // What acts on a whole row: at its right, or at the foot of its card.
  const rowButtons = (rowIndex: number) => (
    <>
      {field.movableRows && moveButton(rowIndex, -1)}
      {field.movableRows && moveButton(rowIndex, 1)}
      {removeButton(rowIndex)}
    </>
  )

  // Options of a multiple-select or ID-pick column that no row has picked,
  // shown for information only (the column's `showUnpicked` label), such as
  // P4.5a's "Functions not in any organ" or P4.2's "Cases with no mesh study".
  const unpicked = columns.flatMap((column) => {
    if (
      column.type !== "select" ||
      !column.showUnpicked ||
      (!column.multiple && !column.storesId)
    ) {
      return []
    }

    const described = Array.isArray(column.optionsFrom)

    const valueOf = (option: string) =>
      described ? idOfOption(option) : option

    const picked = new Set(
      rows.flatMap((row) => {
        const raw = textOf(row[column.key]) ?? ""

        return column.multiple ? picksOf(raw) : raw ? [raw.trim()] : []
      })
    )

    const left = column.options.filter((option) => !picked.has(valueOf(option)))

    return [{ label: column.showUnpicked, options: left }]
  })

  // A row is a warning while a select of it holds one of its `warnsOn`
  // answers, such as D8.3's gear answered No.
  // A summary nobody has typed anything for yet says Failed without the red.
  function warns(row: RawRow) {
    if (quiet && shownOnly && field.fixedRows) {
      return false
    }

    return columns.some(
      (column) =>
        column.type === "select" &&
        column.warnsOn?.includes(textOf(row[column.key]) ?? "") === true
    )
  }

  // The values the table opened with size its columns (tableLayout), so
  // typing never moves them.
  const [opened] = useState(() => openingValues(columns, field, rows))

  const [openedReadRows] = useState(() =>
    field.compactReadOnly && field.systemFilled && shownOnly
      ? rows.map((row) =>
          Object.fromEntries(
            columns.map((column) => [column.key, textOf(row[column.key]) ?? ""])
          )
        )
      : undefined
  )

  // A row's comment button is in the cell with what the row is known by. A row just
  // added has none until it is saved and has its ID.
  const keyColumn = useRowComments()?.takes(field.key)
    ? rowKeyColumn(field)
    : undefined

  const commentRows = keyColumn ? namedRows(field, typed) : []

  function commentButton(rowIndex: number, column: Column) {
    const row = commentRows[rowIndex]

    return (
      row &&
      column.key === keyColumn && (
        <RowCommentButton
          row={{ field: field.key, table: headingOf(field.label), ...row }}
        />
      )
    )
  }

  // Its rows stay cards at every width: the very card a row is on a phone, without
  // what draws the grid once there is room (`@md:`), and with more of its cells side by
  // side.
  const asCards = field.layout === "cards"

  const look = (classes: string) =>
    asCards
      ? classes
          .replace("flex flex-col gap-1", cardCell)
          .split(" ")
          .filter((name) => !name.startsWith("@md:"))
          .join(" ")
      : classes

  // On a card, a cell the app works out is short enough to share a line.
  const isWide = (column: Column) =>
    wideTypes.includes(column.type) &&
    !(asCards && column.systemFilled && !column.numbered)

  // What the app works out starts a line of its own under what is typed.
  const firstWorkedOut = columns.find(
    ({ systemFilled, numbered }) => systemFilled && !numbered
  )?.key

  const layout = tableLayout(
    columns,
    field.fixedRows,
    growable,
    opened,
    keyColumn,
    field.movableRows
  )

  // Rows that are only read and hold nothing but text and choices need less room
  // when they are fixed rows or opt in with `compactReadOnly`.
  const readRows = field.fixedRows ?? openedReadRows

  const asRead =
    usesReadOnlyLayout(field) && readRows
      ? readOnlyLayout(columns, readRows)
      : undefined

  return (
    <div ref={box} className="@container w-full">
      <TableScroll
        asCards={asCards}
        className={look("table-scroll @md:overflow-x-auto")}
        columns={columns.length}
        layout={asRead ?? layout}
      >
        <div
          role="table"
          aria-label={field.label}
          style={vars({
            "--table-columns": (asRead ?? layout).columns,
            "--table-least": (asRead ?? layout).least,
          })}
          className={look(
            "flex scroll-mt-48 flex-col outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset xl:scroll-mt-80 @md:min-w-[var(--table-least)]"
          )}
        >
          <div
            role="row"
            className={look(
              `column-header-row hidden border-b border-foreground/20 @md:grid ${rowGrid}`
            )}
          >
            {columns.map((column) => (
              <div
                key={column.key}
                role="columnheader"
                className="border-r border-foreground/20 px-4 py-2 whitespace-nowrap last:border-r-0"
              >
                {column.label}
              </div>
            ))}
            {growable && (
              <div role="columnheader">
                <span className="sr-only">
                  {field.movableRows ? "Move or remove" : "Remove"}
                </span>
              </div>
            )}
          </div>
          {rows.length === 0 && (
            <div role="row">
              <div role="cell" className="px-4 py-4">
                {shownOnly || (sourced && !addable) ? (
                  <EmptyState size="inline" title={field.emptySays ?? "None"} />
                ) : (
                  <EmptyState
                    size="inline"
                    title="Nothing here yet"
                    // Whoever only reads the table has no Add row.
                    description={
                      disabled ? undefined : "Press Add row to start the list."
                    }
                  />
                )}
              </div>
            </div>
          )}
          {rows.map((row, rowIndex) => (
            <div
              key={rowIndex}
              role="row"
              // A row whose select holds a warning answer, such as D8.3's
              // gear answered No, reads red.
              data-warns={warns(row) || undefined}
              className={look(
                `grid p-4 not-last:border-b not-last:border-foreground/20 @md:p-0 ${rowGrid} ${asCards ? "gap-y-1 @3xl:grid-cols-4" : ""} ${warns(row) ? "warn-row" : ""}`
              )}
            >
              {columns.map((column, columnIndex) => {
                const id = `${idPrefix}${field.key}-${rowIndex}-${column.key}`
                const message = cellError(rowIndex, column.key)

                const locked =
                  columnIndex === 0 && (fixed || rowIndex < labelledCount)

                const label =
                  (field.prefilledRows ?? field.lockedRows)?.[rowIndex] ?? ""

                const readOnly = readOnlyTypes.includes(column.type)

                const ownControl = own.control?.({
                  field: field.key,
                  column: column.key,
                  row,
                  rows,
                  id,
                  label: column.label,
                  value: textOf(row[column.key]) ?? "",
                  onChange: (value) => setCell(rowIndex, column.key, value),
                  required: column.required,
                  invalid: message !== undefined,
                  describedBy: message ? `${id}-error` : undefined,
                })

                if (locked) {
                  return (
                    <div
                      key={column.key}
                      role="cell"
                      className={look(
                        "fixed-cell col-span-2 flex items-center gap-2 text-base font-medium @md:col-span-1 @md:border-r @md:border-foreground/20 @md:px-4 @md:py-3 @md:last:border-r-0"
                      )}
                    >
                      <span className="flex min-w-0 flex-col">
                        <span className="[overflow-wrap:anywhere]">
                          {label}
                        </span>
                        {field.rowNotes?.[label] && (
                          <span className="text-xs font-normal text-muted-foreground">
                            {field.rowNotes[label]}
                          </span>
                        )}
                      </span>
                    </div>
                  )
                }

                // A fixed row's PDF preview of the tool it names, in a preview
                // column or in place of another column's input (rowPreviews),
                // such as T3.D4.8a's client files. A row the person added has
                // none.
                const rowPreview =
                  column.type === "pdfPreview"
                    ? undefined
                    : rowPreviewsOf(column.rowPreviews?.[rowIndex])[0]

                // Each preview the cell shows: one, or several, such as
                // D10.3's brief and Pr-Set, the later ones only where the
                // project has them.
                const cellKey = previewCellKey(field.key, rowIndex, column.key)

                const shownKeys = rowPreviewsOf(
                  column.type === "pdfPreview"
                    ? undefined
                    : column.rowPreviews?.[rowIndex]
                )
                  .map((_, place) => previewKeyAt(cellKey, place))
                  .filter((key, place) => place === 0 || key in previews)

                // A row read from another tool's record shows that record's
                // PDF, such as a D7.4 vendor's RFQ (`rowsFrom` with
                // `records`), as does a row the app fills, such as a D9.7
                // inspection's latest run.
                const recordPreview =
                  column.type === "pdfPreview" &&
                  (field.rowsFrom?.records || field.systemFilled)
                    ? previews[previewCellKey(field.key, rowIndex, column.key)]
                        ?.name
                    : undefined

                const fixedText =
                  rowPreview ??
                  recordPreview ??
                  fixedValue(field, rowIndex, column.key)

                if (column.type === "pdfPreview" || rowPreview) {
                  return (
                    <div
                      key={column.key}
                      role="cell"
                      className={look(
                        "col-span-2 flex flex-col gap-1 @md:col-span-1 @md:justify-center @md:border-r @md:border-foreground/20 @md:px-4 @md:py-2 @md:last:border-r-0"
                      )}
                    >
                      <span
                        className={look(
                          "pt-2 text-xs text-muted-foreground @md:sr-only @md:pt-0"
                        )}
                      >
                        {cellLabel(column, row)}
                        <span className="sr-only">, row {rowIndex + 1}</span>
                      </span>
                      {fixedText === undefined ? (
                        // A row the person added: no source.
                        <span className="text-base text-muted-foreground">
                          -
                        </span>
                      ) : (
                        // The name at the left and View at the right, so the
                        // buttons of every row line up in one column.
                        (shownKeys.length > 0 ? shownKeys : [cellKey]).map(
                          (key, place) => (
                            <span
                              key={key}
                              className="flex items-center justify-between gap-3 text-base"
                            >
                              <span className="min-w-0 break-words">
                                {previews[key]?.name ?? fixedText}
                              </span>
                              <PdfPreviewField
                                id={place === 0 ? id : `${id}-${place + 1}`}
                                field={{
                                  key,
                                  label:
                                    place === 0
                                      ? `${column.label} for ${rowName(rowIndex)}`
                                      : `${previews[key]?.name ?? column.label} for ${rowName(rowIndex)}`,
                                }}
                              />
                            </span>
                          )
                        )
                      )}
                    </div>
                  )
                }

                // A cell the app writes: a fixed row's value, with its
                // [bracketed] names filled in, or the row's number.
                const numbered = isKept(column)
                  ? ids[rowIndex]
                  : rowNumber(column, rowIndex, row)

                if (fixedText !== undefined || numbered !== undefined) {
                  return (
                    <div
                      key={column.key}
                      role="cell"
                      data-fixed={fixedText !== undefined}
                      className={look(
                        `flex flex-col gap-1 @md:justify-center @md:border-r @md:border-foreground/20 @md:px-4 @md:py-3 @md:last:border-r-0 ${isWide(column) ? "col-span-2 @md:col-span-1" : ""}`
                      )}
                    >
                      <span
                        className={look(
                          "pt-2 text-xs text-muted-foreground @md:sr-only @md:pt-0"
                        )}
                      >
                        {cellLabel(column, row)}
                        <span className="sr-only">, row {rowIndex + 1}</span>
                      </span>
                      <span
                        className={`flex items-start gap-2 text-base [overflow-wrap:anywhere] ${fixedText === undefined ? "" : "fixed-cell"}`}
                      >
                        <span className="flex min-w-0 flex-col">
                          <span
                            className={
                              fixedText === undefined ? "whitespace-nowrap" : ""
                            }
                          >
                            {fixedText === undefined
                              ? numbered
                              : fillText(fixedText, fills)}
                          </span>
                          {/* The row's note, under its first fixed cell,
                            such as D3.5's two amounts beside check 2.1. */}
                          {fixedText !== undefined &&
                            field.fixedRowNotes?.[rowIndex] &&
                            Object.keys(
                              field.fixedRows?.[rowIndex] ?? {}
                            )[0] === column.key && (
                              <span className="text-xs text-muted-foreground">
                                {fillText(field.fixedRowNotes[rowIndex], fills)}
                              </span>
                            )}
                        </span>
                        {commentButton(rowIndex, column)}
                      </span>
                      {/* A save that sent an ID the app did not give. */}
                      {message && isKept(column) && (
                        <p role="alert" className="text-sm text-destructive">
                          {message}
                        </p>
                      )}
                    </div>
                  )
                }

                // A cell the row's choice does not use, such as Up to of a target
                // that is not Between two, or one of a row the project does not need.
                if (
                  !isUsed(column, row) ||
                  isUnneededCell(field, rowIndex, column)
                ) {
                  // A card leaves it out.
                  if (asCards) {
                    return null
                  }

                  return (
                    <div
                      key={column.key}
                      role="cell"
                      className={look(
                        `flex flex-col gap-1 @md:justify-center @md:border-r @md:border-foreground/20 @md:px-4 @md:py-3 @md:last:border-r-0 ${isWide(column) ? "col-span-2 @md:col-span-1" : ""}`
                      )}
                    >
                      <span
                        className={look(
                          "pt-2 text-xs text-muted-foreground @md:sr-only @md:pt-0"
                        )}
                      >
                        {cellLabel(column, row)}
                        <span className="sr-only">, row {rowIndex + 1}</span>
                      </span>
                      <span className="fixed-cell text-base">-</span>
                    </div>
                  )
                }

                // A cell a signature or the lock sets, such as D2.14's "PM
                // received this notice", or the app fills in a row read from
                // another tool, such as D3.2's status, reads as what it holds,
                // wrapping so nothing is cut off.
                const setBySigning = [
                  ...(field.setOnSign ?? []),
                  ...(field.setOnLock ?? []),
                ].some(
                  (rule) => rule.row === rowIndex && rule.column === column.key
                )

                const kept = isKeptCell(rowIndex, column.key)

                const lockedNow =
                  !shownOnly &&
                  lockedColumns.some(({ key }) => key === column.key)

                if (
                  setBySigning ||
                  kept ||
                  lockedNow ||
                  (isSourcedRow(rowIndex) && column.systemFilled)
                ) {
                  return (
                    <div
                      key={column.key}
                      role="cell"
                      className={look(
                        `flex flex-col gap-1 @md:justify-center @md:border-r @md:border-foreground/20 @md:px-4 @md:py-3 @md:last:border-r-0 ${isWide(column) ? "col-span-2 @md:col-span-1" : ""}`
                      )}
                    >
                      <span
                        className={look(
                          "pt-2 text-xs text-muted-foreground @md:sr-only @md:pt-0"
                        )}
                      >
                        {cellLabel(column, row)}
                        <span className="sr-only">, row {rowIndex + 1}</span>
                      </span>
                      {/* As every cell nobody can change, such as P3b.2's
                        Linked FID on a row started from P3b.1. */}
                      <span className="flex items-start gap-2">
                        <span
                          id={id}
                          // As a result in a row that is typed, further down.
                          data-tone={
                            column.type === "select"
                              ? column.tones?.[textOf(row[column.key]) ?? ""]
                              : undefined
                          }
                          className="fixed-cell flex min-w-0 flex-1 items-start gap-2 text-base [overflow-wrap:anywhere]"
                        >
                          {column.emphasis === "firstWord" ? (
                            <BoldFirstWord
                              text={String(row[column.key] ?? "")}
                            />
                          ) : lockedNow ? (
                            lockedText(column, row[column.key]) || "-"
                          ) : (
                            String(row[column.key] ?? "")
                          )}
                        </span>
                        {commentButton(rowIndex, column)}
                        {column.copyable && (
                          <CopyButton
                            text={textOf(row[column.key]) ?? ""}
                            label={`${column.label}, row ${rowIndex + 1}`}
                          />
                        )}
                      </span>
                      {lockedNow && message && (
                        <p
                          id={`${id}-error`}
                          className="text-sm text-destructive"
                        >
                          {message}
                        </p>
                      )}
                    </div>
                  )
                }

                if (column.type === "select" && notNeeded(rowIndex)) {
                  return (
                    <div
                      key={column.key}
                      role="cell"
                      className={look(
                        "flex flex-col gap-1 @md:justify-center @md:border-r @md:border-foreground/20 @md:px-4 @md:py-3 @md:last:border-r-0"
                      )}
                    >
                      <span
                        className={look(
                          "pt-2 text-xs text-muted-foreground @md:sr-only @md:pt-0"
                        )}
                      >
                        {cellLabel(column, row)}
                        <span className="sr-only">, row {rowIndex + 1}</span>
                      </span>
                      <span className="text-base text-muted-foreground">
                        Not needed
                      </span>
                    </div>
                  )
                }

                // A canvas in the row, such as P4.5b's organ structure for
                // each synthesis: Open canvas, then the saved picture.
                if (column.type === "drawing") {
                  return (
                    <div
                      key={column.key}
                      role="cell"
                      className={look(
                        "col-span-2 flex flex-col gap-1 @md:col-span-1 @md:border-r @md:border-foreground/20 @md:p-3 @md:last:border-r-0"
                      )}
                    >
                      <span
                        className={look(
                          "pt-2 text-xs text-muted-foreground @md:sr-only @md:pt-0"
                        )}
                      >
                        {cellLabel(column, row)}
                        <span className="sr-only">, row {rowIndex + 1}</span>
                      </span>
                      <DrawingField
                        id={id}
                        label={`${column.label}, row ${rowIndex + 1}`}
                        value={drawingOfText(textOf(row[column.key]))}
                        recordId={recordId}
                        readOnly={disabled || shownOnly}
                        invalid={message !== undefined}
                        describedBy={message ? `${id}-error` : undefined}
                        compact
                        onChange={(drawing) =>
                          setCell(
                            rowIndex,
                            column.key,
                            drawing ? JSON.stringify(drawing) : ""
                          )
                        }
                      />
                      {message && (
                        <p
                          id={`${id}-error`}
                          role="alert"
                          className="px-0 pb-1 text-sm text-destructive"
                        >
                          {message}
                        </p>
                      )}
                    </div>
                  )
                }

                // A signature in the row, such as D8.3's Technician
                // Signature or D8.1's Supervisor Sign-off: who signed and
                // when, and Sign for the person whose it is to give, only
                // on a row as saved, so nobody signs what is not saved yet.
                if (column.type === "signature") {
                  const savedRow = saved[rowIndex]

                  const mine =
                    onSign !== undefined &&
                    savedRow !== undefined &&
                    signable.some(
                      (each) =>
                        each.row === rowIndex && each.column === column.key
                    )

                  const signature = savedRow?.[column.key]

                  // One drawn on site, such as a D11.3 operator's, shows
                  // its drawing on the white it was drawn on.
                  const drawing = recordId
                    ? drawingOfSignature(signature)
                    : undefined

                  return (
                    <div
                      key={column.key}
                      role="cell"
                      className={look(
                        "col-span-2 flex flex-col gap-1 @md:col-span-1 @md:justify-center @md:border-r @md:border-foreground/20 @md:px-4 @md:py-2 @md:last:border-r-0"
                      )}
                    >
                      <span
                        className={look(
                          "pt-2 text-xs text-muted-foreground @md:sr-only @md:pt-0"
                        )}
                      >
                        {cellLabel(column, row)}
                        <span className="sr-only">, row {rowIndex + 1}</span>
                      </span>
                      {drawing && recordId && (
                        <span className="drawing-preview" data-size="signature">
                          {/* eslint-disable-next-line @next/next/no-img-element -- a private file through the app, never optimised */}
                          <img
                            src={fileAddress(recordId, drawing)}
                            alt={`${column.label}, row ${rowIndex + 1}, as drawn`}
                          />
                        </span>
                      )}
                      <span className="flex flex-wrap items-center justify-between gap-3 text-base">
                        <span
                          id={id}
                          className="min-w-0 [overflow-wrap:anywhere]"
                        >
                          {signatureText(signature, { withTime: true })}
                        </span>
                        {mine && (
                          <ActionButton
                            variant="secondary"
                            aria-label={`Sign ${column.label}, row ${rowIndex + 1}`}
                            aria-describedby={
                              message ? `${id}-error` : undefined
                            }
                            className="bg-foreground/10 hover:bg-foreground/20"
                            disabled={pending}
                            onClick={() => onSign(rowIndex, column.key)}
                          >
                            Sign
                          </ActionButton>
                        )}
                      </span>
                      {message && (
                        <p
                          id={`${id}-error`}
                          role="alert"
                          className="pb-1 text-sm text-destructive"
                        >
                          {message}
                        </p>
                      )}
                    </div>
                  )
                }

                // A row signed off in a column that freezes it, such as
                // D8.4's stage, reads as saved and is no longer edited.
                const frozen = columns.some(
                  (each) =>
                    each.type === "signature" &&
                    each.freezesRow === true &&
                    isSignature(saved[rowIndex]?.[each.key])
                )

                if (shownOnly || frozen) {
                  return (
                    <div
                      key={column.key}
                      role="cell"
                      className={look(
                        `flex flex-col gap-1 @md:justify-center @md:border-r @md:border-foreground/20 @md:px-4 @md:py-3 @md:last:border-r-0 ${isWide(column) ? "col-span-2 @md:col-span-1" : ""}`
                      )}
                    >
                      <span
                        className={look(
                          "pt-2 text-xs text-muted-foreground @md:sr-only @md:pt-0"
                        )}
                      >
                        {cellLabel(column, row)}
                        <span className="sr-only">, row {rowIndex + 1}</span>
                      </span>
                      <ShownCell
                        column={column}
                        value={row[column.key]}
                        recordId={recordId}
                        rowNumber={rowIndex + 1}
                      />
                    </div>
                  )
                }

                // A list of cards, such as P4.1a's options, each labelled
                // after the row's `labelAfter` cell, such as "2A".
                if (column.type === "list") {
                  const afterColumn = columns.find(
                    (other) => other.key === column.labelAfter
                  )

                  const after = afterColumn
                    ? (rowNumber(afterColumn, rowIndex, row) ??
                      textOf(row[afterColumn.key]) ??
                      "")
                    : undefined

                  return (
                    <div
                      key={column.key}
                      role="cell"
                      className={look(
                        "col-span-2 flex flex-col gap-1 @md:col-span-1 @md:border-r @md:border-foreground/20 @md:p-3 @md:last:border-r-0"
                      )}
                    >
                      <span
                        className={look(
                          "pt-2 text-xs text-muted-foreground @md:sr-only @md:pt-0"
                        )}
                      >
                        {cellLabel(column, row)}
                        <span className="sr-only">, row {rowIndex + 1}</span>
                      </span>
                      <ListCell
                        column={column}
                        id={id}
                        value={textOf(row[column.key]) ?? ""}
                        after={after}
                        recordId={recordId}
                        disabled={disabled || shownOnly}
                        invalid={message !== undefined}
                        describedBy={message ? `${id}-error` : undefined}
                        onChange={(value) =>
                          setCell(rowIndex, column.key, value)
                        }
                      />
                      {message && (
                        <p
                          id={`${id}-error`}
                          role="alert"
                          className="px-0 pb-1 text-sm text-destructive"
                        >
                          {message}
                        </p>
                      )}
                    </div>
                  )
                }

                const dependsOn =
                  "dependsOn" in column ? column.dependsOn : undefined

                const blockedByDependency =
                  dependsOn !== undefined && textOf(row[dependsOn]) === ""

                // Several picks, such as P1.6's Source Requirement: their
                // IDs open their tools even while the inputs are shut.
                if (column.type === "select" && column.multiple) {
                  return (
                    <div
                      key={column.key}
                      role="cell"
                      className={look(
                        "col-span-2 flex flex-col gap-1 @md:col-span-1 @md:justify-center @md:border-r @md:border-foreground/20 @md:p-3 @md:last:border-r-0"
                      )}
                    >
                      <label
                        htmlFor={id}
                        className={look(
                          "pt-2 text-xs text-muted-foreground @md:sr-only @md:pt-0"
                        )}
                      >
                        {cellLabel(column, row)}
                        <span className="sr-only">, row {rowIndex + 1}</span>
                      </label>
                      <MultiPickCell
                        table={field.key}
                        column={column}
                        id={id}
                        value={textOf(row[column.key]) ?? ""}
                        onChange={(value) =>
                          setCell(rowIndex, column.key, value)
                        }
                        disabled={disabled || blockedByDependency}
                        invalid={message !== undefined}
                        describedBy={message ? `${id}-error` : undefined}
                      />
                      {message && (
                        <p
                          id={`${id}-error`}
                          className="px-0 pb-1 text-sm text-destructive"
                        >
                          {message}
                        </p>
                      )}
                    </div>
                  )
                }

                return (
                  <div
                    key={column.key}
                    role="cell"
                    className={look(
                      `relative flex flex-col gap-1 @md:justify-center @md:border-r @md:border-foreground/20 @md:p-3 @md:last:border-r-0 ${isWide(column) ? "col-span-2 @md:col-span-1" : ""} ${asCards && column.key === firstWorkedOut ? "col-start-1" : ""}`
                    )}
                  >
                    <label
                      htmlFor={id}
                      className={look(
                        "pt-2 text-xs text-muted-foreground @md:sr-only @md:pt-0"
                      )}
                    >
                      {cellLabel(column, row)}
                      <span className="sr-only">, row {rowIndex + 1}</span>
                    </label>
                    {/* A copyable cell's Copy button sits outside the
                      fieldset, so a reader of a locked record can still
                      copy it, such as D6.5.1's file name. */}
                    <div className="flex min-w-0 items-start gap-2">
                      {/* A picture cell keeps its preview open on a locked
                        record and hides its own buttons instead. */}
                      <fieldset
                        disabled={
                          (disabled &&
                            !isPicture(column) &&
                            !own.staysOpen?.(field.key, column.key, row)) ||
                          blockedByDependency
                        }
                        className="flex min-w-0 flex-1 items-start gap-2 border-0 p-0"
                      >
                        <div className="min-w-0 flex-1">
                          {ownControl ? (
                            ownControl
                          ) : column.key === field.pickOne?.column ? (
                            <RadioGroup
                              value={row[column.key] === true ? "picked" : ""}
                              onValueChange={(value) =>
                                pick(rowIndex, column.key, value === "picked")
                              }
                              aria-label={`${column.label}: ${rowName(rowIndex)}`}
                              className="flex h-12 items-center"
                            >
                              <RadioGroupItem
                                id={id}
                                value="picked"
                                aria-label={rowName(rowIndex)}
                                aria-invalid={message !== undefined}
                                aria-describedby={
                                  message ? `${id}-error` : undefined
                                }
                              />
                            </RadioGroup>
                          ) : column.copyable ? (
                            // A value to copy, such as D6.5.1's file name,
                            // wraps so all of it shows, even on a phone.
                            <span
                              id={id}
                              className="fixed-cell flex min-h-12 items-center text-base [overflow-wrap:anywhere]"
                            >
                              {textOf(row[column.key]) || "-"}
                            </span>
                          ) : column.wraps ||
                            (column.systemWhen && isSystemCell(column, row)) ? (
                            // What the app works out, on as many lines as it
                            // needs, read out as it changes.
                            <output
                              id={id}
                              data-tone={toneOf(
                                column,
                                textOf(row[column.key]) ?? ""
                              )}
                              className={`flex min-h-12 items-center px-1 text-base [overflow-wrap:anywhere] ${isWarningText(column, textOf(row[column.key]) ?? "") ? "text-destructive" : "fixed-cell"}`}
                            >
                              {textOf(row[column.key]) || "-"}
                            </output>
                          ) : readOnly ? (
                            <FieldControl
                              cell={rowCell(columns, column, rowIndex, rows)}
                              id={id}
                              value={row[column.key]}
                              onChange={() => undefined}
                            />
                          ) : column.type === "fileLink" ? (
                            <FileCell
                              id={id}
                              value={textOf(row[column.key]) ?? ""}
                              recordId={recordId}
                              picture={column.picture}
                              large={column.large}
                              {...(column.pdfOnly
                                ? { accept: "application/pdf" }
                                : "accept" in column && column.accept
                                  ? { accept: column.accept }
                                  : {})}
                              label={`${column.label}, row ${rowIndex + 1}`}
                              readOnly={disabled}
                              invalid={message !== undefined}
                              describedBy={message ? `${id}-error` : undefined}
                              onChange={(value) =>
                                setCell(rowIndex, column.key, value)
                              }
                            />
                          ) : !disabled &&
                            opensInPopUp(
                              rowCell(columns, column, rowIndex, rows)
                            ) ? (
                            <TextCell
                              id={id}
                              value={textOf(row[column.key]) ?? ""}
                              onChange={(value) =>
                                setCell(rowIndex, column.key, value)
                              }
                              label={column.label}
                              row={rowTitle(rowIndex)}
                              placeholder={column.placeholders?.[rowIndex]}
                              firstWordBold={column.emphasis === "firstWord"}
                              required={column.required}
                              invalid={message !== undefined}
                              describedBy={message ? `${id}-error` : undefined}
                            />
                          ) : (
                            <FieldControl
                              cell={
                                // On a record the person can't change, a
                                // text cell reads as wrapping text, so a
                                // long section name is never cut off.
                                disabled &&
                                opensInPopUp(
                                  rowCell(columns, column, rowIndex, rows)
                                )
                                  ? wrapped(column)
                                  : rowCell(columns, column, rowIndex, rows)
                              }
                              id={id}
                              value={row[column.key]}
                              onChange={(value) =>
                                setCell(rowIndex, column.key, value)
                              }
                              invalid={message !== undefined}
                              describedBy={message ? `${id}-error` : undefined}
                              placeholder={
                                column.placeholders?.[rowIndex] ??
                                // A choice in a narrow column asks briefly.
                                (column.type === "select"
                                  ? "Choose"
                                  : undefined)
                              }
                              // Every field in a row starts one line tall, so a
                              // row reads level; a long answer grows as it is
                              // typed.
                              // A long choice on a card wraps, as there is no
                              // wider column to read it in.
                              inputClassName={
                                column.type === "longText" ||
                                (disabled && opensInPopUp(column))
                                  ? "min-h-12 py-[0.6875rem]"
                                  : asCards && column.type === "select"
                                    ? "h-auto! min-h-12 py-2 text-start whitespace-normal!"
                                    : ""
                              }
                            />
                          )}
                        </div>
                      </fieldset>
                      {column.copyable && (
                        <CopyButton
                          text={textOf(row[column.key]) ?? ""}
                          label={`${column.label}, row ${rowIndex + 1}`}
                        />
                      )}
                    </div>
                    {message && (
                      <p
                        id={`${id}-error`}
                        className={look(
                          "px-0 pb-1 text-sm text-destructive @md:px-4"
                        )}
                      >
                        {message}
                      </p>
                    )}
                  </div>
                )
              })}
              {growable && (
                <div
                  role="cell"
                  className={look(
                    "hidden items-center justify-center gap-1 @md:flex"
                  )}
                >
                  {canRemove(rowIndex) && rowButtons(rowIndex)}
                </div>
              )}
              {canRemove(rowIndex) && (
                <div
                  className={look(
                    `col-span-2 flex justify-end gap-2 @md:hidden ${asCards ? "row-span-3 self-end @3xl:col-span-1 @3xl:col-start-4" : ""}`
                  )}
                >
                  {rowButtons(rowIndex)}
                </div>
              )}
            </div>
          ))}
          {total && (
            <Subtotal
              columns={columns}
              column={total.column}
              text={total.text}
              label={field.subtotalLabel ?? "Subtotal"}
            />
          )}
          {/* A table that picks one of its fixed rows holds no others. */}
          {!fixed &&
            (!sourced || addable) &&
            !shownOnly &&
            !disabled &&
            !field.pickOne &&
            !field.onlyFixedRows &&
            !field.keptRows?.only && (
              <div role="row">
                <div role="cell" className={look("p-4 @md:p-3")}>
                  <Button
                    type="button"
                    variant="secondary"
                    className="tile-action"
                    disabled={disabled}
                    data-add-row
                    onClick={() =>
                      onChange([
                        ...typed,
                        {
                          ...newRow(field),
                          ...(kept && { [kept.column]: waitingId() }),
                        },
                      ])
                    }
                  >
                    <PlusIcon aria-hidden />
                    Add row
                  </Button>
                </div>
              </div>
            )}
        </div>
      </TableScroll>
      {unpicked.map(({ label, options: left }) => (
        <div key={label} className="note-panel mt-2 px-4 py-3">
          <p className="text-xs text-muted-foreground">{label}</p>
          {left.length === 0 ? (
            <p className="mt-1 text-base text-muted-foreground">None</p>
          ) : (
            <ul className="mt-2 flex flex-col gap-1">
              {left.map((option) => (
                <li key={option} className="text-base">
                  {option}
                </li>
              ))}
            </ul>
          )}
        </div>
      ))}
      <AlertDialog
        open={removingRow !== null}
        onOpenChange={(open) => {
          if (!open) setRemoving(null)
        }}
      >
        <AlertDialogContent
          // Back to the row's button, or on to the next once it is gone.
          onCloseAutoFocus={(event) => {
            event.preventDefault()
            focusFrom(asked.row)
          }}
        >
          <AlertDialogHeader>
            <AlertDialogTitle>{`Remove ${asked.name}?`}</AlertDialogTitle>
            <AlertDialogDescription>
              This removes the row and its answers.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Keep it</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => {
                if (removingRow !== null) removeRow(removingRow)
                setRemoving(null)
              }}
            >
              Remove
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  )
}

// A column as one row's cell offers it: a select with the options of its
// fixed row (rowOptions), such as T3.D4.8a's Created or Pending, or with
// the table's other rows (optionsFromRows), such as P2.2's Dependency, or those
// rows by the IDs they keep (optionsFromKeptRows), such as Academy's Prev SID. A
// text column's fixed row with options of its own is a select of them,
// such as D10.6's Verified or Not verified for the vault row.
// A text cell shown as a long-text one: a box that wraps and grows to its
// text rather than a one-line input.
function wrapped(column: Column): Column {
  return { key: column.key, label: column.label, type: "longText" }
}

function rowCell(
  columns: TableField["columns"],
  column: Column,
  rowIndex: number,
  rows: readonly RawRow[]
): Column {
  const own = rowOptionsAt(column, rowIndex)

  if (column.type === "text" && own) {
    return {
      key: column.key,
      label: column.label,
      type: "select",
      options: own,
      required: column.required,
    }
  }

  const picks = keptRowPicks(columns, column, rows, rowIndex)

  if (picks && column.type === "select") {
    return {
      ...column,
      options: [...column.options, ...picks.map(({ id }) => id)],
      optionNames: Object.fromEntries(
        picks.map(({ id, option }) => [id, option])
      ),
    }
  }

  if (column.type === "select" && column.storesId && !column.multiple) {
    return {
      ...column,
      options: column.options.map(idOfOption),
      optionNames: Object.fromEntries(
        column.options.map((option) => [idOfOption(option), option])
      ),
    }
  }

  const options =
    column.type === "select"
      ? (own ?? rowPickOptions(column, rowIndex, rows.length))
      : undefined

  return options && column.type === "select" ? { ...column, options } : column
}

// What a read-only cell says: a yes or no answer, the checked items of a
// checklist, or the text itself.
function shownText(column: Column, value: RawCell | undefined) {
  const answers = flagsOf(value)

  if (answers) {
    return column.type === "checklist"
      ? column.items.filter((item) => answers[item]).join(", ")
      : ""
  }

  if (value === true) {
    return "Yes"
  }

  if (value === false) {
    return "No"
  }

  const text = textOf(value) ?? ""

  // A day reads as the date picker shows one, such as 21 Jun 2027.
  return column.type === "date" ? shownDay(text) : text
}

// The same for a cell that is locked for now, whose time reads as its box showed it.
const lockedText = (column: Column, value: RawCell | undefined) =>
  column.type === "time"
    ? shownTime(textOf(value) ?? "")
    : shownText(column, value)

// A picture cell, such as D6.5.2a's Image, whose preview opens on a locked
// record too.
function isPicture(column: Column) {
  return column.type === "fileLink" && column.picture === true
}

// A value shown as it was saved. A stored file link is an Open file button that
// goes through the ERM, so it only opens for a person who may read the record.
// With no link, or no saved record yet, there is nothing to open.
function ShownCell({
  column,
  value,
  recordId,
  rowNumber,
}: {
  column: Column
  value: RawCell | undefined
  recordId?: string
  rowNumber: number
}) {
  const fileAddress = useFileAddress()
  const text = shownText(column, value)

  // A page in the ERM, such as a record to read.
  if (text.startsWith("/projects/")) {
    return (
      <Button asChild variant="outline" size="sm" className="self-start">
        <a href={text}>
          Open<span className="sr-only">, row {rowNumber}</span>
        </a>
      </Button>
    )
  }

  if (column.type !== "fileLink") {
    // A result of the app has its colour here too, as in a table that is typed in.
    const tone = column.wraps === true ? toneOf(column, text) : undefined
    const isToned = tone === "bad" || tone === "done"

    return (
      <span
        data-tone={isToned ? tone : undefined}
        className={`text-base break-words ${isToned ? "fixed-cell" : ""}`}
      >
        {text}
      </span>
    )
  }

  if (!text || !recordId) {
    return null
  }

  return (
    <Button asChild variant="outline" size="sm" className="self-start">
      <a
        href={fileAddress(recordId, text)}
        target="_blank"
        rel="noopener noreferrer"
      >
        Open file
        <span className="sr-only">, row {rowNumber}</span>
      </a>
    </Button>
  )
}

function Subtotal({
  columns,
  column,
  text,
  label,
}: {
  columns: Column[]
  column: string
  text: string
  label: string
}) {
  const position = columns.findIndex((entry) => entry.key === column) + 1

  return (
    <div
      role="row"
      style={vars({ "--at": position })}
      className={`grid border-t border-foreground/20 text-base font-medium ${rowGrid}`}
    >
      <div role="cell" className="px-4 py-3 @md:col-start-1">
        {label}
      </div>
      <div
        role="cell"
        className="px-4 py-3 text-right tabular-nums @md:col-start-[var(--at)] @md:row-start-1 @md:text-left"
      >
        {text}
      </div>
    </div>
  )
}

// A cell's first word in bold, such as the action word of P3b.1's function
// names on a row P4.1a started from it (packages/engine/src/fields/emphasis.ts).
function BoldFirstWord({ text }: { text: string }) {
  const { first, rest } = firstWordOf(text)

  return (
    <span>
      <strong className="font-semibold">{first}</strong>
      {rest}
    </span>
  )
}

// The text each column holds when the table opens: its fixed rows' values,
// the first column's fixed row names and the rows it starts on.
function openingValues(
  columns: readonly Column[],
  field: TableField,
  rows: readonly RawRow[]
): Record<string, string[]> {
  const names = field.prefilledRows ?? field.lockedRows ?? []

  return Object.fromEntries(
    columns.map((column, index) => [
      column.key,
      [
        ...(index === 0 ? names : []),
        ...(field.fixedRows ?? []).map((row) => row[column.key] ?? ""),
        ...rows.map((row) => textOf(row[column.key]) ?? ""),
      ],
    ])
  )
}
