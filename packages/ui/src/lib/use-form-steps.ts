import { useEffect, useRef, useState, type RefObject } from "react"

import { itemGridsOf } from "@imhogen/engine/fields/item-grid"
import { keptColumnsOf } from "@imhogen/engine/fields/kept-ids"
import { rowPicksOf } from "@imhogen/engine/fields/own-rows"
import type { Field } from "@imhogen/engine/tools/define-tool"
import { changedPlace, focusPlace } from "@imhogen/ui/lib/changed-place"
import {
  isSameAnswer,
  noSteps,
  redone,
  undone,
  withChange,
  withEveryStep,
  type FormSteps,
} from "@imhogen/ui/lib/form-steps"
import { withOtherIds, type GivenIds } from "@imhogen/ui/lib/kept-rows"
import {
  isSameButLeft,
  withLeftCells,
  type LeftCell,
} from "@imhogen/ui/lib/left-cells"
import { useOpenForm } from "@imhogen/ui/lib/open-forms"

// A box people type in, whose keys are one step until they pause.
const isTypedIn = (target: EventTarget) =>
  target instanceof HTMLTextAreaElement ||
  (target instanceof HTMLInputElement &&
    !["checkbox", "radio", "file", "button"].includes(target.type))

export const keptPartsOf = (fields: readonly Field[]) => ({
  kept: keptColumnsOf(fields),
  grids: itemGridsOf(fields),
  picks: rowPicksOf(fields),
})

// The steps of a form, for Undo and Redo. An undo is an edit like any other: it shows at
// once and goes to `save`, so the server checks it as it checks typing. The steps are gone
// with the form, which starts anew when its answers come from somewhere else.
export function useFormSteps<Answer, Follows>({
  isOn,
  name,
  form,
  element,
  fields,
  leaves = [],
  idOf,
  follows,
  save,
}: {
  // Off for an app without undo, and where nothing can be typed.
  isOn: boolean
  name: string
  form: {
    getValues: () => Record<string, Answer>
    setValue: (field: string, answer: Answer) => void
  }
  element: RefObject<HTMLElement | null>
  fields: readonly Field[]
  // The cells no step changes.
  leaves?: readonly LeftCell[]
  idOf: (key: string) => string
  // What the form remembers of the answers that follow others. Without it an answer that
  // was put back would no longer follow, or would follow once more.
  follows: { read: () => Follows; write: (follows: Follows) => void }
  save: () => void
}) {
  type Values = Record<string, Answer>

  type Held = { values: Values; follows: Follows }

  const steps = useRef<FormSteps<Held>>(noSteps)
  // What the form holds since the last change, so a change is kept with what was before.
  const now = useRef<Values>(undefined)
  const typedIn = useRef<object>(undefined)
  const [can, setCan] = useState({ undo: false, redo: false })

  const read = () => ({ ...form.getValues() })

  useEffect(() => {
    if (isOn) {
      now.current ??= read()
    }
  })

  function put(next: FormSteps<Held>) {
    steps.current = next

    const may = { undo: next.past.length > 0, redo: next.future.length > 0 }

    setCan((was) =>
      was.undo === may.undo && was.redo === may.redo ? was : may
    )
  }

  // What the form holds, with the very answers it held before where they are the same, so
  // a hundred steps keep each of them once.
  function reread(): Values {
    const before = now.current
    const values = read()

    for (const key of Object.keys(values)) {
      if (before && isSameAnswer(before[key], values[key])) {
        values[key] = before[key]!
      }
    }

    now.current = values

    return values
  }

  function changed(field: string) {
    if (!isOn) {
      return
    }

    const before = now.current
    const values = reread()

    if (
      !before ||
      before[field] === values[field] ||
      isSameButLeft(leaves, field, before[field], values[field])
    ) {
      return
    }

    put(
      withChange(steps.current, {
        held: { values: before, follows: follows.read() },
        field,
        box: typedIn.current,
        at: Date.now(),
      })
    )
  }

  function go(move: typeof undone<Held>) {
    // A form that is held for a moment, such as while a suggestion is accepted.
    if (!element.current || element.current.closest("[inert]")) {
      return
    }

    const values = reread()
    const moved = move(steps.current, { values, follows: follows.read() })

    if (!moved) {
      return
    }

    const { field } = moved.to

    const held = {
      ...moved.to.held,
      values: withLeftCells(
        leaves,
        keptColumnsOf(fields),
        moved.to.held.values,
        values
      ),
    }

    const others = Object.keys(held.values).filter(
      (key) => !isSameAnswer(values[key], held.values[key])
    )

    for (const key of others) {
      form.setValue(key, held.values[key]!)
    }

    follows.write(held.follows)
    now.current = held.values
    put(moved.steps)
    save()

    const key = others.includes(field) ? field : others[0]
    const of = fields.find((each) => each.key === key)

    if (of) {
      const place = changedPlace(of, values[of.key], held.values[of.key])

      // Once the answers are drawn.
      requestAnimationFrame(() => {
        if (element.current) {
          focusPlace(element.current, idOf, place)
        }
      })
    }
  }

  useOpenForm(
    isOn
      ? {
          name,
          element,
          canUndo: can.undo,
          canRedo: can.redo,
          undo: () => go(undone),
          redo: () => go(redone),
        }
      : undefined
  )

  return {
    // A change the person made in this field.
    changed,
    // A change the form made by itself after it, which belongs to the same step.
    followed() {
      if (isOn) {
        reread()
      }
    },
    // A save gave new rows their ID. The form has it already.
    given(ids: GivenIds) {
      if (!isOn) {
        return
      }

      const parts = keptPartsOf(fields)

      steps.current = withEveryStep(steps.current, (held) => ({
        ...held,
        values: withOtherIds(parts, held.values, (id) => ids.get(id)),
      }))
      reread()
    },
    // Hears, before any answer changes, that a key was typed in a box.
    onInputCapture(event: { target: EventTarget }) {
      typedIn.current = isTypedIn(event.target) ? event.target : undefined
      setTimeout(() => {
        typedIn.current = undefined
      })
    },
  }
}
