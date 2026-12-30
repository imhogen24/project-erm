"use client"

import { PlusIcon, TrashIcon } from "@phosphor-icons/react"
import { useRef, useState, type ReactNode } from "react"

import { controlClass } from "@imhogen/ui/components/field-control"
import { EmptyState } from "@imhogen/ui/components/empty-state"
import { RowCommentButton } from "@imhogen/ui/components/row-comments"
import { TableBox } from "@imhogen/ui/components/sheet-table"
import { TextCell } from "@imhogen/ui/components/text-cell"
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
import { Button } from "@imhogen/ui/components/ui/button"
import { Input } from "@imhogen/ui/components/ui/input"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@imhogen/ui/components/ui/select"
import { headingOf } from "@imhogen/ui/lib/headings"
import { cn } from "@imhogen/ui/lib/utils"
import { namedRows } from "@imhogen/engine/fields/comment-rows"
import {
  ACROSS,
  allowedNumberText,
  gridNumber,
  gridCellKey,
  isGridPick,
  isOffered,
  newRowId,
  pickText,
  withoutGone,
  type GridAnswer,
  type GridItem,
  type GridPick,
  type GridRow,
  type GridSources,
  type ItemGridValue,
  type ItemGridWorked,
} from "@imhogen/engine/fields/item-grid"
import { scoreFromText } from "@imhogen/engine/fields/score-grid"
import type { ItemGridField } from "@imhogen/engine/tools/define-tool"

type Props = {
  field: ItemGridField
  title: string
  value: ItemGridValue
  // The items across and the rows down, as they are now.
  sources: GridSources
  // What the app works out of the answers.
  worked: ItemGridWorked
  // The IDs of the rows the server has, which take comments.
  savedRows: readonly string[]
  readOnly: boolean
  errors: { row?: number; column?: string; message: string }[]
  onChange: (value: ItemGridValue) => void
  // Put before every HTML id (ToolForm).
  idPrefix?: string
}

type OwnColumn = ItemGridField["before"][number]

type Cell = ItemGridField["cells"][number]

type Bounds = { min: number; max: number; decimals: number }

// Whether a number in the range may need more room than a score, such as a price.
const isLong = ({ max, decimals }: Bounds) => String(max).length + decimals > 6

// Whether a row's own column holds text people type. A percentage, or a value the app
// works out, is only as wide as its header.
const isWide = ({ type }: OwnColumn) =>
  type !== "percentage" && type !== "worked"

const PERCENT: Bounds = { min: 0, max: 100, decimals: 2 }

const border = "border-foreground/20"

// A number as it is typed: only what can be one in its range is taken. The text is
// kept while it is typed, so "0." stays until the next digit, and reads as what was
// kept once the box is left.
function NumberCell({
  value,
  bounds,
  label,
  isPercent = false,
  invalid,
  describedBy,
  onChange,
}: {
  value: number | undefined
  bounds: Bounds
  label: string
  isPercent?: boolean
  invalid: boolean
  describedBy?: string
  onChange: (value: number | undefined) => void
}) {
  const [text, setText] = useState(value === undefined ? "" : String(value))
  const [held, setHeld] = useState(value)

  // It changed from outside, such as in the copy of this box for a phone.
  if (value !== held) {
    setHeld(value)
    setText(value === undefined ? "" : String(value))
  }

  const box = (
    <Input
      // The number keys of an iPhone have no minus.
      inputMode={bounds.min < 0 ? "text" : "decimal"}
      autoComplete="off"
      aria-label={label}
      aria-required
      aria-invalid={invalid || undefined}
      aria-describedby={describedBy}
      value={text}
      className={cn(
        controlClass,
        "w-full min-w-16 tabular-nums",
        isLong(bounds) ? "md:w-40" : "md:w-20",
        isPercent && "min-w-24 pr-9 md:w-24"
      )}
      onChange={(event) => {
        const next = event.target.value.trim()

        if (!allowedNumberText(next, bounds)) {
          return
        }

        const number = scoreFromText(next, bounds) ?? undefined

        setText(next)
        setHeld(number)
        onChange(number)
      }}
      onBlur={() => setText(held === undefined ? "" : String(held))}
    />
  )

  return isPercent ? (
    <div className="unit-field relative md:w-24">
      {box}
      <span
        aria-hidden
        className="unit-mark pointer-events-none absolute inset-y-0 right-3 flex items-center text-sm text-muted-foreground"
      >
        %
      </span>
    </div>
  ) : (
    box
  )
}

// One of the row's options. A pick that is no longer one stays in view until another
// is chosen.
function PickCell({
  value,
  row,
  label,
  invalid,
  describedBy,
  onChange,
}: {
  value: GridPick | undefined
  row: GridRow
  label: string
  invalid: boolean
  describedBy?: string
  onChange: (value: GridPick) => void
}) {
  const isGone = value !== undefined && !isOffered(row, value)

  return (
    <Select
      value={value ? pickText(value) : ""}
      onValueChange={(next) => {
        const option = row.options.find((each) => pickText(each) === next)

        if (option) {
          onChange(option)
        }
      }}
    >
      <SelectTrigger
        aria-label={label}
        aria-required
        aria-invalid={invalid || undefined}
        aria-describedby={describedBy}
        // An option is a phrase, so it wraps and is never cut off.
        className="h-auto min-h-12 w-full py-2 text-base whitespace-normal"
      >
        <SelectValue placeholder="Choose an option" />
      </SelectTrigger>
      <SelectContent>
        {isGone && (
          <SelectItem value={pickText(value)} disabled>
            {pickText(value)}
          </SelectItem>
        )}
        {row.options.map((option) => (
          <SelectItem key={pickText(option)} value={pickText(option)}>
            {pickText(option)}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  )
}

// What the app works out, and an answer someone only reads: text with no box.
function Shown({
  children,
  isWorked = false,
}: {
  children: string | undefined
  isWorked?: boolean
}) {
  return (
    <span
      className={cn(
        "flex min-h-12 items-center text-base [overflow-wrap:anywhere] tabular-nums",
        isWorked && "fixed-cell"
      )}
    >
      {children?.trim() ? children : "-"}
    </span>
  )
}

const ownText = ({ type }: OwnColumn, held: string | number | undefined) =>
  held !== undefined && type === "percentage" ? `${held} %` : String(held ?? "")

const answerText = (held: GridAnswer | undefined) =>
  held === undefined ? "" : isGridPick(held) ? pickText(held) : String(held)

const capitalised = (text: string) =>
  `${text.charAt(0).toUpperCase()}${text.slice(1)}`

// A grid whose columns follow a list of items, such as Academy's concepts: the rows down
// the side, a group of cells for each item, the row's own cells before and after them,
// and what the app works out in the cells and under them. On a phone a switcher shows
// one item at a time, each row a card.
export function ItemGrid({
  field,
  title,
  value,
  sources: { items, rows },
  worked,
  savedRows,
  readOnly,
  errors,
  onChange,
  idPrefix = "",
}: Props) {
  const [active, setActive] = useState<string>()
  const [removing, setRemoving] = useState<number>()
  // The row the question was about, kept while it closes.
  const [asked, setAsked] = useState(0)
  const box = useRef<HTMLDivElement>(null)

  const { rows: from, cells } = field
  const current = items.find(({ id }) => id === active) ?? items[0]
  const isAdded = "added" in from
  // A row may be on the screen before a save gave it its ID.
  const mayBeNew = isAdded || ("from" in from && from.from.tool === undefined)
  const canRemove = isAdded && !readOnly
  const shows = "from" in from ? from.from.shows : []
  // The columns before the row's own: a number, or what it is read with.
  const leading = Math.max(shows.length, 1)

  const listed = errors.filter(({ row }) => row === undefined)
  const listId = `${idPrefix}${field.key}-error`

  const errorAt = (row: number, column: string) =>
    errors.find((each) => each.row === row && each.column === column)?.message

  // Whether some answers of the item are missing, which the list under the grid says.
  const lacks = (item: string) => listed.some(({ column }) => column === item)

  const rowTitle = (row: GridRow, index: number) =>
    "from" in from ? row.id : `${field.rowName.one} ${index + 1}`

  function setCell(
    item: string,
    row: string,
    key: string,
    answer: GridAnswer | undefined
  ) {
    const others = { ...value.cells[item]?.[row] }

    delete others[key]

    onChange({
      ...value,
      cells: {
        ...value.cells,
        [item]: {
          ...value.cells[item],
          [row]: answer === undefined ? others : { ...others, [key]: answer },
        },
      },
    })
  }

  function setOwn(row: string, key: string, held: string | number | undefined) {
    const others = { ...value.own[row] }

    delete others[key]

    onChange({
      ...value,
      own: {
        ...value.own,
        [row]: held === undefined ? others : { ...others, [key]: held },
      },
    })
  }

  // Where the keyboard goes on from a row's Remove, as in a table: the row now in its
  // place, the last row, or Add row.
  function focusFrom(index: number) {
    const shown = (selector: string) =>
      [...(box.current?.querySelectorAll<HTMLElement>(selector) ?? [])].filter(
        (button) => button.offsetParent !== null
      )

    const buttons = shown("[data-remove-row]")

    const next =
      buttons.find((each) => Number(each.dataset.removeRow) >= index) ??
      buttons.at(-1) ??
      shown("[data-add-row]")[0]

    next?.focus()
  }

  function remove(index: number) {
    const ids = rows.flatMap(({ id }, at) => (at === index ? [] : [id]))

    onChange({ ...withoutGone(value, { rows: ids }), rows: ids })
  }

  const removeButton = (index: number) => (
    <Button
      type="button"
      variant="secondary"
      size="icon"
      aria-label={`Remove ${rowTitle(rows[index]!, index)}`}
      data-remove-row={index}
      title="Remove this row"
      className="tile-action size-12 shrink-0"
      onClick={() => {
        setAsked(index)
        setRemoving(index)
      }}
    >
      <TrashIcon aria-hidden className="size-5" />
    </Button>
  )

  const commentRows = namedRows(field, rows)

  const commentButton = (index: number) => {
    const row = commentRows[index]

    return (
      row &&
      (!mayBeNew || savedRows.includes(row.key)) && (
        <RowCommentButton
          row={{ field: field.key, table: headingOf(field.label), ...row }}
        />
      )
    )
  }

  // The message of one cell, under it.
  const withMessage = (
    id: string,
    message: string | undefined,
    held: ReactNode,
    // The IDs of its item ("" for a cell of the row's own), row and column, so an app can
    // lead the keyboard to it.
    at: readonly [item: string, row: string, column: string]
  ) => (
    <div className="flex flex-col gap-1" data-grid-cell={at.join("/")}>
      {held}
      {message && (
        <p id={id} className="text-sm text-destructive">
          {message}
        </p>
      )}
    </div>
  )

  // `place` tells the copy for a phone from the one for a wide screen.
  function ownCell(
    place: string,
    row: GridRow,
    index: number,
    column: OwnColumn
  ) {
    if (column.type === "worked") {
      return <Shown isWorked>{worked.own?.[row.id]?.[column.key]}</Shown>
    }

    const held = value.own[row.id]?.[column.key]

    if (readOnly) {
      return <Shown>{ownText(column, held)}</Shown>
    }

    const message = errorAt(index, column.key)
    const id = `${idPrefix}${place}-${field.key}-${row.id}-${column.key}`
    const errorId = `${id}-error`
    const described = message ? errorId : undefined

    return withMessage(
      errorId,
      message,
      column.type === "percentage" ? (
        <NumberCell
          value={held === undefined ? undefined : Number(held)}
          bounds={PERCENT}
          isPercent
          label={`${column.label}, ${rowTitle(row, index)}`}
          invalid={message !== undefined}
          describedBy={described}
          onChange={(next) => setOwn(row.id, column.key, next)}
        />
      ) : (
        <>
          <label htmlFor={id} className="sr-only">
            {column.label}, {rowTitle(row, index)}
          </label>
          <TextCell
            id={id}
            value={String(held ?? "")}
            label={column.label}
            row={capitalised(rowTitle(row, index))}
            // One needed only in some rows says so once it is missing.
            required={column.required || message !== undefined}
            invalid={message !== undefined}
            describedBy={described}
            onChange={(next) =>
              setOwn(row.id, column.key, next === "" ? undefined : next)
            }
          />
        </>
      ),
      ["", row.id, column.key]
    )
  }

  function itemCell(
    place: string,
    item: GridItem,
    row: GridRow,
    index: number,
    cell: Cell
  ) {
    if (cell.type === "worked") {
      return (
        <Shown isWorked>{worked.cells[item.id]?.[row.id]?.[cell.key]}</Shown>
      )
    }

    const held = value.cells[item.id]?.[row.id]?.[cell.key]

    if (readOnly) {
      return <Shown>{answerText(held)}</Shown>
    }

    const message = errorAt(index, gridCellKey(item.id, cell.key))
    const errorId = `${idPrefix}${place}-${field.key}-${item.id}-${row.id}-${cell.key}-error`
    const isMissing = held === undefined && lacks(item.id)

    const shared = {
      label: `${item.id} ${cell.label}, ${rowTitle(row, index)}`,
      invalid: message !== undefined || isMissing,
      describedBy: message ? errorId : isMissing ? listId : undefined,
      onChange: (next: GridAnswer | undefined) =>
        setCell(item.id, row.id, cell.key, next),
    }

    return withMessage(
      errorId,
      message,
      cell.type === "number" ? (
        <NumberCell {...shared} value={gridNumber(held)} bounds={cell} />
      ) : (
        <PickCell
          {...shared}
          value={isGridPick(held) ? held : undefined}
          row={row}
        />
      ),
      [item.id, row.id, cell.key]
    )
  }

  // What a foot row says for an item: one value for each cell, or one for all.
  const footOf = (key: string, item: string) => worked.foot[key]?.items[item]

  const nameOf = (row: GridRow, index: number) =>
    "fixed" in from ? from.fixed[index] : row.texts[shows.at(-1)?.key ?? ""]

  const isEmpty = items.length === 0 || (rows.length === 0 && !isAdded)

  return (
    <TableBox title={title}>
      {isEmpty ? (
        <EmptyState
          size="inline"
          title={
            items.length === 0
              ? `No ${field.itemName}s yet`
              : `No ${field.rowName.many} yet`
          }
        />
      ) : (
        <div
          ref={box}
          data-field={field.key}
          data-final={readOnly}
          role="group"
          aria-label={field.label}
          className="flex flex-col"
        >
          {/* Phone: one item at a time, each row a card. */}
          <div className="flex flex-col gap-4 p-4 md:hidden">
            <div
              role="group"
              aria-label={`${capitalised(field.itemName)} to show`}
              className="flex flex-wrap gap-2"
            >
              {items.map(({ id }) => {
                const isWrong = errors.some(
                  ({ column }) => column === id || column?.startsWith(`${id} `)
                )

                return (
                  <Button
                    key={id}
                    type="button"
                    size="sm"
                    variant={id === current?.id ? "default" : "secondary"}
                    aria-pressed={id === current?.id}
                    data-grid-item={id}
                    onClick={() => setActive(id)}
                  >
                    {id}
                    {isWrong && (
                      <>
                        <span
                          aria-hidden
                          className="size-2 rounded-full bg-destructive"
                        />
                        <span className="sr-only">, with wrong answers</span>
                      </>
                    )}
                  </Button>
                )
              })}
            </div>
            {current && (
              <>
                {current.name && (
                  <p className="text-sm font-semibold">{current.name}</p>
                )}
                <ol className="flex flex-col gap-3">
                  {rows.map((row, index) => (
                    <li key={row.id} className="tile flex flex-col gap-3 p-3">
                      <div className="flex items-start justify-between gap-2">
                        <p className="min-w-0 text-sm [overflow-wrap:anywhere]">
                          <span className="text-muted-foreground">
                            {"from" in from
                              ? shows
                                  .slice(0, -1)
                                  .map(({ key }) => row.texts[key])
                                  .filter(Boolean)
                                  .join(" · ")
                              : `${index + 1}.`}
                          </span>{" "}
                          {nameOf(row, index)} {commentButton(index)}
                        </p>
                        {canRemove && removeButton(index)}
                      </div>
                      {field.before.map((column) => (
                        <div key={column.key} className="flex flex-col gap-1">
                          <span
                            aria-hidden={!readOnly && column.type !== "worked"}
                            className="text-xs text-muted-foreground"
                          >
                            {column.label}
                          </span>
                          {ownCell("phone", row, index, column)}
                        </div>
                      ))}
                      {/* A label that wraps moves every box of the row down with it. */}
                      <div
                        className={cn(
                          "grid gap-2",
                          cells.length === 2 && "grid-cols-2",
                          cells.length > 2 && "grid-cols-3"
                        )}
                      >
                        {cells.map((cell) => (
                          <div
                            key={cell.key}
                            className="row-span-2 grid min-w-0 grid-rows-subgrid gap-1"
                          >
                            <span
                              aria-hidden={!readOnly && cell.type !== "worked"}
                              className="text-xs text-muted-foreground"
                            >
                              {cell.label}
                            </span>
                            {itemCell("phone", current, row, index, cell)}
                          </div>
                        ))}
                      </div>
                      {field.after.map((column) => (
                        <div key={column.key} className="flex flex-col gap-1">
                          <span
                            aria-hidden={!readOnly && column.type !== "worked"}
                            className="text-xs text-muted-foreground"
                          >
                            {column.label}
                          </span>
                          {ownCell("phone", row, index, column)}
                        </div>
                      ))}
                    </li>
                  ))}
                </ol>
                {field.foot.length > 0 && (
                  <dl className="flex flex-col gap-2 text-sm">
                    {field.foot.map(({ key, label, across }) => {
                      const held = footOf(key, current.id)

                      const said = across
                        ? [{ label: "", text: held?.[ACROSS] }]
                        : [
                            ...field.before.map((column) => ({
                              label: column.label,
                              text: worked.foot[key]?.own?.[column.key],
                            })),
                            ...cells.map((cell) => ({
                              label: cell.label,
                              text: held?.[cell.key],
                            })),
                          ].filter(({ text }) => text !== undefined)

                      return (
                        <div
                          key={key}
                          className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1"
                        >
                          <dt className="font-semibold">{label}</dt>
                          {said.map((each) => (
                            <dd key={each.label} className="tabular-nums">
                              {each.label && (
                                <span className="text-xs text-muted-foreground">
                                  {each.label}{" "}
                                </span>
                              )}
                              {each.text}
                            </dd>
                          ))}
                        </div>
                      )
                    })}
                  </dl>
                )}
              </>
            )}
          </div>

          {/* Wide: the whole grid scrolls sideways when it does not fit. */}
          <div className="table-scroll hidden overflow-x-auto md:block">
            <table
              aria-label={field.label}
              className="w-full min-w-max border-collapse text-sm"
            >
              <thead className="column-header-row">
                <tr className={cn("border-b", border)}>
                  {"from" in from ? (
                    shows.map(({ key, label }) => (
                      <th
                        key={key}
                        rowSpan={cells.length > 1 ? 2 : 1}
                        scope="col"
                        className={cn(
                          "border-r px-4 py-2 text-left align-bottom whitespace-nowrap",
                          border
                        )}
                      >
                        {label}
                      </th>
                    ))
                  ) : (
                    <th
                      rowSpan={cells.length > 1 ? 2 : 1}
                      scope="col"
                      className={cn(
                        "border-r px-4 py-2 text-left align-bottom",
                        "fixed" in from && "w-[28rem] min-w-72",
                        border
                      )}
                    >
                      {"fixed" in from ? capitalised(field.rowName.one) : "SN"}
                    </th>
                  )}
                  {field.before.map((column) => (
                    <th
                      key={column.key}
                      rowSpan={cells.length > 1 ? 2 : 1}
                      scope="col"
                      className={cn(
                        "border-r px-4 py-2 text-left align-bottom whitespace-nowrap",
                        isWide(column) && "min-w-64",
                        border
                      )}
                    >
                      {column.label}
                    </th>
                  ))}
                  {items.map(({ id, name }) => (
                    <th
                      key={id}
                      colSpan={cells.length}
                      scope={cells.length > 1 ? "colgroup" : "col"}
                      className={cn(
                        "border-r px-4 py-2 text-left align-top last:border-r-0",
                        cells.length === 1 &&
                          (cells[0]!.type === "pick" ? "min-w-72" : "min-w-36"),
                        border
                      )}
                    >
                      <span className="block">{id}</span>
                      <span
                        className={cn(
                          "block font-normal [overflow-wrap:anywhere] text-muted-foreground",
                          cells.length === 1 ? "max-w-72" : "max-w-56"
                        )}
                      >
                        {name}
                      </span>
                    </th>
                  ))}
                  {field.after.map((column) => (
                    <th
                      key={column.key}
                      rowSpan={cells.length > 1 ? 2 : 1}
                      scope="col"
                      className={cn(
                        "border-r px-4 py-2 text-left align-bottom whitespace-nowrap last:border-r-0",
                        column.type !== "worked" && "min-w-64",
                        border
                      )}
                    >
                      {column.label}
                    </th>
                  ))}
                  {canRemove && (
                    <th rowSpan={cells.length > 1 ? 2 : 1} className="w-16">
                      <span className="sr-only">Remove</span>
                    </th>
                  )}
                </tr>
                {cells.length > 1 && (
                  <tr className={cn("border-b", border)}>
                    {items.map(({ id }) =>
                      cells.map((cell, at) => (
                        <th
                          key={`${id}-${cell.key}`}
                          scope="col"
                          className={cn(
                            "min-w-28 px-4 py-2 text-left whitespace-nowrap",
                            at === cells.length - 1 &&
                              `border-r last:border-r-0 ${border}`
                          )}
                        >
                          {cell.label}
                        </th>
                      ))
                    )}
                  </tr>
                )}
              </thead>
              <tbody>
                {rows.map((row, index) => (
                  <tr
                    key={row.id}
                    className={cn("border-b align-top last:border-b-0", border)}
                  >
                    {"from" in from ? (
                      shows.map(({ key }, at) => (
                        <td
                          key={key}
                          className={cn(
                            "border-r px-4 py-2",
                            at === 0 ? "whitespace-nowrap" : "max-w-64",
                            border
                          )}
                        >
                          <span className="flex min-h-12 items-center gap-1">
                            {row.texts[key] || "-"}
                            {at === 0 && commentButton(index)}
                          </span>
                        </td>
                      ))
                    ) : (
                      <th
                        scope="row"
                        className={cn(
                          "border-r px-4 py-2 text-left font-normal",
                          border
                        )}
                      >
                        <span className="flex min-h-12 items-center gap-1">
                          <span>
                            <span className="text-muted-foreground">
                              {index + 1}
                              {"fixed" in from && "."}
                            </span>{" "}
                            {"fixed" in from && from.fixed[index]}
                          </span>
                          {commentButton(index)}
                        </span>
                      </th>
                    )}
                    {field.before.map((column) => (
                      <td
                        key={column.key}
                        className={cn(
                          "border-r px-2 py-2",
                          (readOnly || column.type === "worked") &&
                            "max-w-80 px-4",
                          border
                        )}
                      >
                        {ownCell("wide", row, index, column)}
                      </td>
                    ))}
                    {items.map((item) =>
                      cells.map((cell, at) => (
                        <td
                          key={`${item.id}-${cell.key}`}
                          className={cn(
                            "px-2 py-2",
                            (readOnly || cell.type === "worked") && "px-4",
                            cells.length === 1 && "max-w-72",
                            at === cells.length - 1 &&
                              `border-r last:border-r-0 ${border}`
                          )}
                        >
                          {itemCell("wide", item, row, index, cell)}
                        </td>
                      ))
                    )}
                    {field.after.map((column) => (
                      <td
                        key={column.key}
                        className={cn(
                          "border-r px-2 py-2 last:border-r-0",
                          (readOnly || column.type === "worked") &&
                            "max-w-80 px-4",
                          border
                        )}
                      >
                        {ownCell("wide", row, index, column)}
                      </td>
                    ))}
                    {canRemove && (
                      <td className="px-2 py-2">{removeButton(index)}</td>
                    )}
                  </tr>
                ))}
                {field.foot.map(({ key, label, across }) => (
                  <tr
                    key={key}
                    className={cn(
                      "border-t border-b font-semibold last:border-b-0",
                      border
                    )}
                  >
                    <th
                      scope="row"
                      // Beside the row's own cells only where one of them has a total.
                      colSpan={
                        leading +
                        field.before.filter(
                          (column) =>
                            worked.foot[key]?.own?.[column.key] === undefined
                        ).length
                      }
                      className={cn("border-r px-4 py-3 text-left", border)}
                    >
                      {label}
                    </th>
                    {field.before.map((column) => {
                      const said = worked.foot[key]?.own?.[column.key]

                      return (
                        said !== undefined && (
                          <td
                            key={column.key}
                            className={cn("border-r px-4 py-3", border)}
                          >
                            {said}
                          </td>
                        )
                      )
                    })}
                    {items.map(({ id }) => {
                      const held = footOf(key, id)

                      return across ? (
                        <td
                          key={id}
                          colSpan={cells.length}
                          className={cn(
                            "border-r px-4 py-3 last:border-r-0",
                            border
                          )}
                        >
                          {held?.[ACROSS] ?? "-"}
                        </td>
                      ) : (
                        cells.map((cell, at) => (
                          <td
                            key={`${id}-${cell.key}`}
                            className={cn(
                              "px-4 py-3 tabular-nums",
                              at === cells.length - 1 &&
                                `border-r last:border-r-0 ${border}`
                            )}
                          >
                            {held?.[cell.key]}
                          </td>
                        ))
                      )
                    })}
                    {(field.after.length > 0 || canRemove) && (
                      <td colSpan={field.after.length + (canRemove ? 1 : 0)} />
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {canRemove && (
            <div className={cn("border-t p-4", border)}>
              <Button
                type="button"
                variant="secondary"
                className="tile-action"
                data-add-row
                onClick={() =>
                  onChange({
                    ...value,
                    rows: [...rows.map(({ id }) => id), newRowId()],
                  })
                }
              >
                <PlusIcon aria-hidden />
                Add row
              </Button>
            </div>
          )}
        </div>
      )}
      {listed.length > 0 && (
        <ul id={listId} className="flex flex-col gap-1 px-4 pt-3 pb-3">
          {listed.map(({ message }) => (
            <li key={message} className="text-sm text-destructive">
              {message}
            </li>
          ))}
        </ul>
      )}
      <AlertDialog
        open={removing !== undefined}
        onOpenChange={(open) => {
          if (!open) {
            setRemoving(undefined)
          }
        }}
      >
        <AlertDialogContent
          // Back to the row's button, or on to the next once it is gone.
          onCloseAutoFocus={(event) => {
            event.preventDefault()
            focusFrom(asked)
          }}
        >
          <AlertDialogHeader>
            <AlertDialogTitle>
              Remove {field.rowName.one} {asked + 1}?
            </AlertDialogTitle>
            <AlertDialogDescription>
              This removes the row and its answers.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Keep it</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => {
                if (removing !== undefined) {
                  remove(removing)
                }

                setRemoving(undefined)
              }}
            >
              Remove
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </TableBox>
  )
}
