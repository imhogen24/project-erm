// A window over the page that can hold text nobody saved yet, or that uses the keys
// itself, such as the drawing canvas.
export const WINDOWS = [
  "dialog-content",
  "sheet-content",
  "alert-dialog-content",
]
  .map((slot) => `[data-slot="${slot}"]:not([data-state="closed"])`)
  .join(", ")

// The one on top: each is added to the page after the one it was opened from.
export const topWindow = (): Element | undefined =>
  [...document.querySelectorAll(WINDOWS)].at(-1)
