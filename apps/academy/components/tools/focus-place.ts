import type { ToolDefinition } from "@imhogen/engine/tools/define-tool"

import type { ItemAt, WarningPlace } from "@/lib/ai-check"
import { rowIndexOf } from "@/lib/ai-warnings"
import type { ScreenValues } from "@/lib/typed-values"

const CONTROL = "input, textarea, select, button, a[href]"

const isVisible = (element: Element) => element.getClientRects().length > 0

function focusOn(
  element: HTMLElement,
  inline: ScrollLogicalPosition = "nearest"
) {
  if (!element.matches(`${CONTROL}, [tabindex]`)) {
    element.tabIndex = -1
  }

  element.focus({ preventScroll: true })

  // The middle of something taller than the window, such as a table on a phone, shows
  // neither its title nor the focus around it. Its start does.
  const isTall = element.offsetHeight > window.innerHeight * 0.6

  element.scrollIntoView({
    block: isTall ? "start" : "center",
    inline,
  })
}

const shown = (selector: string, holder: ParentNode = document) =>
  [...holder.querySelectorAll<HTMLElement>(selector)].filter(isVisible)

// Runs a step once no dialog is on the page. One that closes stays a moment, keeps the
// focus until then and gives it back to its button as it goes.
function afterDialogs(step: () => void) {
  if (document.querySelector("[role=dialog]")) {
    requestAnimationFrame(() => afterDialogs(step))
  } else {
    setTimeout(step)
  }
}

// The first of these that is on the page, or else its title, once what was just pressed is
// gone.
export function focusSoon(ids: readonly string[]) {
  afterDialogs(() => {
    const next =
      ids
        .map((id) => document.getElementById(id))
        .find((element) => element !== null) ??
      document.querySelector<HTMLElement>("h1")

    if (next) {
      focusOn(next)
    }
  })
}

// Puts the keyboard in the cell a warning or a note is about, at every width. A cell with
// nothing to type in gives way to its row, and a row to its table. In a list it goes to the
// item, or to the button that adds one.
export function focusWarningPlace(
  place: WarningPlace,
  tool: ToolDefinition,
  values: ScreenValues,
  item?: ItemAt
) {
  const label = tool.fields.find(({ key }) => key === place.field)?.label

  const whole = shown("table, [role=table], [role=group]").find(
    (element) => element.getAttribute("aria-label") === label
  )

  if (place.type === "gridCell" && whole) {
    const holder = whole.closest<HTMLElement>("[role=group]") ?? whole

    // On a phone the grid shows one item at a time.
    shown("[data-grid-item]", holder)
      .find(({ dataset }) => dataset.gridItem === place.itemId)
      ?.click()

    const at = [place.itemId, place.rowId, place.column].join("/")

    setTimeout(() => {
      const cell = shown("[data-grid-cell]", holder).find(
        ({ dataset }) => dataset.gridCell === at
      )

      // In the middle of a grid that scrolls sideways, clear of its faded edge.
      focusOn(cell?.querySelector<HTMLElement>(CONTROL) ?? holder, "center")
    })

    return
  }

  const row =
    place.type === "rowCell"
      ? `${place.field}-${rowIndexOf(tool, values, place)}-`
      : undefined

  if (item && row && place.type === "rowCell") {
    const cell = CSS.escape(`${row}${place.column}`)

    const [target] = [
      ...shown(`#${cell}-${item.index}-${CSS.escape(item.part)}`),
      ...shown(`#${cell} [data-add-item]`),
    ]

    if (target) {
      focusOn(target)

      return
    }
  }

  const inRow = row ? shown(`[id^="${CSS.escape(row)}"]`) : []

  const target =
    inRow.find(
      ({ id }) => place.type === "rowCell" && id === `${row}${place.column}`
    ) ??
    inRow[0] ??
    whole ??
    // A field outside a table.
    document.getElementById(place.field)

  if (target) {
    focusOn(target)
  }
}
