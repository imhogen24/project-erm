import { z } from "zod"

import { itemGridOf, type GridAnswer } from "@imhogen/engine/fields/item-grid"

import { isSameAnswer } from "@imhogen/ui/lib/form-steps"

// Where an answer changed, so the keyboard can go there. Without a row it is the whole
// field, such as a table that lost one, and without a column the whole row.
export type ChangedPlace = {
  field: string
  row?: number
  column?: string
  // A cell of a grid, by its item ("" for the row's own), its row and its column.
  gridCell?: { item: string; at: string }
}

const cellsIn = z.record(z.string(), z.unknown()).catch({})

const rowsIn = z.array(cellsIn).catch([])

const othersIn = <One, Other>(
  one: Readonly<Record<string, One>>,
  other: Readonly<Record<string, Other>>
) =>
  [...new Set([...Object.keys(one), ...Object.keys(other)])].filter(
    (key) => JSON.stringify(one[key]) !== JSON.stringify(other[key])
  )

export function changedPlace<Value>(
  field: { key: string; type: string },
  before: Value,
  after: Value
): ChangedPlace {
  if (field.type === "itemGrid") {
    const [one, other] = [itemGridOf(before), itemGridOf(after)]

    const parts = [
      ...[
        ...new Set([...Object.keys(one.cells), ...Object.keys(other.cells)]),
      ].map((item) => ({
        item,
        one: one.cells[item] ?? {},
        other: other.cells[item] ?? {},
      })),
      { item: "", one: one.own, other: other.own },
    ]

    for (const part of parts) {
      for (const row of new Set([
        ...Object.keys(part.one),
        ...Object.keys(part.other),
      ])) {
        const [column] = othersIn<GridAnswer | string, GridAnswer | string>(
          part.one[row] ?? {},
          part.other[row] ?? {}
        )

        if (column !== undefined && isSameAnswer(one.rows, other.rows)) {
          return {
            field: field.key,
            gridCell: {
              item: part.item,
              at: [part.item, row, column].join("/"),
            },
          }
        }
      }
    }

    return { field: field.key }
  }

  if (field.type !== "table") {
    return { field: field.key }
  }

  const [one, other] = [rowsIn.parse(before), rowsIn.parse(after)]

  // A row went away: what is left of it is the table.
  if (other.length < one.length) {
    return { field: field.key }
  }

  const row = other.findIndex((each, index) => !isSameAnswer(one[index], each))

  if (row === -1) {
    return { field: field.key }
  }

  const columns =
    other.length === one.length ? othersIn(one[row]!, other[row]!) : []

  // Several cells of it is another row in this place, such as one that moved.
  return {
    field: field.key,
    row,
    ...(columns.length > 0 && { column: columns[0]! }),
  }
}

const CONTROL =
  "input:enabled, textarea:enabled, select:enabled, button:enabled, a[href]"

const isVisible = (element: Element) => element.getClientRects().length > 0

function focusOn(element: HTMLElement) {
  if (!element.matches(`${CONTROL}, [tabindex]`)) {
    element.tabIndex = -1
  }

  element.focus({ preventScroll: true })

  // The middle of something taller than the window shows neither its title nor the ring
  // around it. Its start does.
  element.scrollIntoView({
    block: element.offsetHeight > window.innerHeight * 0.6 ? "start" : "center",
    inline: "nearest",
  })
}

// Brings the answer into view and gives it the focus. A cell with nothing to type in gives
// way to its row, and a row to its table.
export function focusPlace(
  form: HTMLElement,
  idOf: (key: string) => string,
  { field, row, column, gridCell }: ChangedPlace
) {
  const shown = (selector: string, holder: ParentNode = form) =>
    [...holder.querySelectorAll<HTMLElement>(selector)].filter(isVisible)

  const box =
    shown("[data-field]").find(({ dataset }) => dataset.field === field) ?? form

  if (gridCell) {
    // On a phone the grid shows one item at a time.
    shown("[data-grid-item]", box)
      .find(({ dataset }) => dataset.gridItem === gridCell.item)
      ?.click()

    // Once that item is drawn.
    setTimeout(() => {
      const cell = shown("[data-grid-cell]", box).find(
        ({ dataset }) => dataset.gridCell === gridCell.at
      )

      focusOn(cell?.querySelector<HTMLElement>(CONTROL) ?? whole())
    })

    return
  }

  function whole() {
    return shown("[role=table], [role=group], ul", box)[0] ?? box
  }

  if (row !== undefined) {
    const inRow = shown(`[id^="${CSS.escape(`${idOf(field)}-${row}-`)}"]`, box)
    const id = `${idOf(field)}-${row}-${column}`

    // The cell itself, or what is in it, such as an item of a list or its button.
    const cell =
      inRow.find((each) => each.id === id && each.matches(CONTROL)) ??
      inRow.find((each) => each.id.startsWith(id) && each.matches(CONTROL)) ??
      inRow
        .filter((each) => each.id.startsWith(id))
        .flatMap((each) => shown(CONTROL, each))[0] ??
      inRow.find((each) => each.matches(CONTROL))

    focusOn(cell ?? whole())

    return
  }

  const single = document.getElementById(idOf(field))

  if (single && form.contains(single) && isVisible(single)) {
    focusOn(
      single.matches(CONTROL) ? single : (shown(CONTROL, single)[0] ?? single)
    )

    return
  }

  focusOn(
    shown("[role=table], [role=group]", box)[0] ?? shown(CONTROL, box)[0] ?? box
  )
}
