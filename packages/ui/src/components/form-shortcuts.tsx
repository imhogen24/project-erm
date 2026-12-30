"use client"

import { useEffect } from "react"

import { shortcutOf } from "@imhogen/ui/lib/form-shortcuts"
import { openForms, openSavers } from "@imhogen/ui/lib/open-forms"
import { topWindow } from "@imhogen/ui/lib/windows"

// Where text is typed that is no answer of the form, such as a comment.
const TYPED =
  'textarea, [contenteditable="true"], input:not([type="checkbox"], [type="radio"], [type="button"])'

// A list or a small panel that hangs from a button. It keeps the keys while it is open.
const HANGS =
  '[data-slot="popover-content"], [data-slot="select-content"], [data-slot="dropdown-menu-content"]'

type Placed = { element: { current: HTMLElement | null } }

// Whether a form is what the person works in: it stands in the window on top, or on the
// page while none is open. A window with no form of its own keeps the keys to itself.
const isInFront = ({ element }: Placed) => {
  const window = topWindow()

  return (
    element.current !== null &&
    (window
      ? window.contains(element.current)
      : element.current.getClientRects().length > 0)
  )
}

function onKeyDown(event: KeyboardEvent) {
  const shortcut = shortcutOf(event)

  if (shortcut === "save") {
    // The browser never opens its own window, also where nothing can be saved.
    event.preventDefault()

    if (!event.repeat) {
      for (const saver of openSavers().filter(isInFront)) {
        void saver.save()
      }
    }

    return
  }

  const target = event.target instanceof Element ? event.target : undefined

  if (!shortcut || event.defaultPrevented || target?.closest(HANGS)) {
    return
  }

  const form = openForms().find(isInFront)

  if (
    !form ||
    (target?.closest(TYPED) && !form.element.current?.contains(target))
  ) {
    return
  }

  // Also with nothing to undo: the browser's own would change the box behind the form.
  event.preventDefault()
  form[shortcut]()
}

// Hears Ctrl+S, Ctrl+Z, Ctrl+Shift+Z and Ctrl+Y on the whole page and hands them to the
// form in front. An app that wants them puts it once around its pages.
export function FormShortcuts() {
  useEffect(() => {
    window.addEventListener("keydown", onKeyDown)

    return () => window.removeEventListener("keydown", onKeyDown)
  }, [])

  return null
}
