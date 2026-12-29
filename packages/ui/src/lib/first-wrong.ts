// A control marked as wrong, or the message under a field that marks none, such
// as a table with no rows or a signature.
const marks =
  '[aria-invalid="true"], button[data-invalid="true"], [id$="-error"]'

const controls = "input, textarea, select, button, [tabindex]"

// Brings the first thing marked as wrong in `box` into view, with the focus on
// it. One that is not on screen, such as the phone's copy of a grid on a wide
// screen, is passed by.
export function showFirstWrong(box: HTMLElement | null) {
  const marked = [...(box?.querySelectorAll<HTMLElement>(marks) ?? [])].find(
    (element) => element.getClientRects().length > 0
  )

  if (!marked) {
    return
  }

  // A mark around a whole grid says little: its message does.
  const message = marked.getAttribute("aria-describedby")

  const shown = marked.matches(controls)
    ? marked
    : (message && document.getElementById(message)) || marked

  bringIntoView(shown)
}

// Brings one thing on the page into view, with the focus on it. A control that is off, as
// on a sheet that is only read, takes no focus, so what is around it does.
export function bringIntoView(element: HTMLElement) {
  const shown = element.matches(":disabled")
    ? (element.parentElement ?? element)
    : element

  if (!shown.matches(controls)) {
    shown.tabIndex = -1
  }

  shown.focus({ preventScroll: true })
  // In the middle, clear of the bar pinned to the top of the page.
  shown.scrollIntoView({ block: "center", inline: "nearest" })
}
