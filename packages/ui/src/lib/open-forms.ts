import { useEffect, useRef, useSyncExternalStore, type RefObject } from "react"

// The forms on the page that a shortcut or a button outside them works on. Two can be
// open at once, such as a sheet and the minutes in the panel over it.

type Element = RefObject<HTMLElement | null>

export type OpenForm = {
  // The form's `idPrefix`, "" for that of the page.
  name: string
  element: Element
  canUndo: boolean
  canRedo: boolean
  undo: () => void
  redo: () => void
}

type Saver = { element: Element; save: () => Promise<void> }

const forms = new Map<string, OpenForm>()

const savers = new Set<Saver>()

const listeners = new Set<() => void>()

const told = () => {
  for (const listener of listeners) {
    listener()
  }
}

function watch(listener: () => void) {
  listeners.add(listener)

  return () => {
    listeners.delete(listener)
  }
}

export const openForms = () => [...forms.values()]

export const openSavers = () => [...savers]

// Puts a form with undo here while `form` is given, and tells whoever shows its steps.
export function useOpenForm(form: OpenForm | undefined) {
  const name = form?.name

  useEffect(() => {
    if (form) {
      forms.set(form.name, form)
      told()
    }
  })

  useEffect(() => {
    if (name === undefined) {
      return
    }

    return () => {
      forms.delete(name)
      told()
    }
  }, [name])
}

// Puts what Ctrl+S does here, for a form that saves by itself.
export function useSaveShortcut(
  element: Element,
  save: () => Promise<void>,
  isOn = true
) {
  const latest = useRef(save)

  useEffect(() => {
    latest.current = save
  })

  useEffect(() => {
    if (!isOn) {
      return
    }

    const saver = { element, save: () => latest.current() }

    savers.add(saver)

    return () => {
      savers.delete(saver)
    }
  }, [element, isOn])
}

const NOTHING = "off off"

// What the form of this name can undo and redo now, for the buttons.
export function useStepsOf(name: string) {
  const state = useSyncExternalStore(
    watch,
    () => {
      const form = forms.get(name)

      return form
        ? `${form.canUndo ? "undo" : "off"} ${form.canRedo ? "redo" : "off"}`
        : NOTHING
    },
    () => NOTHING
  )

  return {
    canUndo: state.startsWith("undo"),
    canRedo: state.endsWith("redo"),
    undo: () => forms.get(name)?.undo(),
    redo: () => forms.get(name)?.redo(),
  }
}
