export type FormShortcut = "save" | "undo" | "redo"

type Keys = Pick<
  KeyboardEvent,
  "key" | "ctrlKey" | "metaKey" | "shiftKey" | "altKey"
>

// Ctrl+S, Ctrl+Z, Ctrl+Shift+Z and Ctrl+Y, or with Cmd, also with Caps Lock. Cmd+Y is the
// browser's own. With Alt it is another shortcut, or a letter.
export function shortcutOf(event: Keys): FormShortcut | undefined {
  if (event.ctrlKey === event.metaKey || event.altKey) {
    return undefined
  }

  switch (event.key.toLowerCase()) {
    case "s": {
      return event.shiftKey ? undefined : "save"
    }

    case "z": {
      return event.shiftKey ? "redo" : "undo"
    }

    case "y": {
      return event.ctrlKey && !event.shiftKey ? "redo" : undefined
    }

    default: {
      return undefined
    }
  }
}
