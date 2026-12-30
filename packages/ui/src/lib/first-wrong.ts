import type { FieldError } from "@imhogen/engine/records/validate"

// A control marked as wrong, or the message under a field that marks none, such
// as a table with no rows or a signature.
const marks =
  '[aria-invalid="true"], button[data-invalid="true"], [id$="-error"]'

const controls = "input, textarea, select, button, [tabindex]"

type Place = Pick<FieldError, "field" | "row" | "column">

// The answers a mark is about, from its own ID and that of its message.
const answersOf = (mark: HTMLElement) =>
  `${mark.id} ${mark.getAttribute("aria-describedby") ?? ""}`
    .split(" ")
    .map((id) => id.replace(/-error$/, ""))

// The mark of one answer: of its cell, else of its whole field. A cell of a grid is named
// with its field in the middle.
function markAt(marked: HTMLElement[], { field, row, column }: Place) {
  const cell = [field, row, column]
    .filter((part) => part !== undefined)
    .join("-")

  const markWhere = (isIt: (id: string) => boolean) =>
    marked.find((mark) => answersOf(mark).some(isIt))

  return (
    markWhere((id) => id === cell) ??
    markWhere((id) => id === field) ??
    markWhere((id) => id.includes(`-${field}-`))
  )
}

// Brings the first thing marked as wrong in `box`, or the one at `place`, into view, with
// the focus on it. One that is not on screen, such as the phone's copy of a grid on a wide
// screen, is passed by.
export function showFirstWrong(box: HTMLElement | null, place?: Place) {
  const all = [...(box?.querySelectorAll<HTMLElement>(marks) ?? [])].filter(
    (element) => element.getClientRects().length > 0
  )

  const marked = (place && markAt(all, place)) ?? all[0]

  if (!marked) {
    return
  }

  // A mark around a whole grid says little: its message does.
  const message = marked.getAttribute("aria-describedby")

  const shown = marked.matches(controls)
    ? marked
    : (message && document.getElementById(message)) || marked

  if (!shown.matches(controls)) {
    shown.tabIndex = -1
  }

  shown.focus({ preventScroll: true })
  // In the middle, clear of the bar pinned to the top of the page.
  shown.scrollIntoView({ block: "center", inline: "nearest" })
}
