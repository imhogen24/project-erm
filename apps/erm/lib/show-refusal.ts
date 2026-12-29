// The `ref` of a refusal at the top of a long form whose button is at the
// bottom: brings it into view and gives it the focus as it appears, so it is
// read and Tab goes on to the first field. The message must leave the page
// before the next try, or a second refusal is not shown again.
export function showRefusal(message: HTMLElement | null) {
  message?.scrollIntoView({ block: "center" })
  message?.focus({ preventScroll: true })
}
