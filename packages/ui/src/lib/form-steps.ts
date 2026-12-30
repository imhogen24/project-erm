// The steps of a form that undo and redo go through, as pure functions. A step is kept as
// what the form held before it, so taking it back brings back everything it changed, also
// what the form changed by itself because of it.

// The last steps that are kept.
export const MOST_STEPS = 100

// Typing on in the same box is one step until it pauses for longer than this.
export const TYPING_PAUSE = 1000

type Step<Held> = {
  // What the form held on the other side of it.
  held: Held
  // The field the person changed.
  field: string
}

export type FormSteps<Held> = {
  // The oldest first.
  past: readonly Step<Held>[]
  // What was undone, the last undone last.
  future: readonly Step<Held>[]
  // The box that is typed in, and when its last key came. None after any other step.
  typing?: { box: object; at: number }
}

export const noSteps = { past: [], future: [] }

// The steps after a change by the person. `box` is the one that was typed in, and none
// for a pick, a tick or a row, which are a step each.
export function withChange<Held>(
  { past, typing }: FormSteps<Held>,
  { held, field, box, at }: Step<Held> & { box?: object; at: number }
): FormSteps<Held> {
  const typesOn =
    box !== undefined &&
    typing?.box === box &&
    at - typing.at <= TYPING_PAUSE &&
    past.length > 0

  return {
    past: typesOn ? past : [...past, { held, field }].slice(-MOST_STEPS),
    future: [],
    ...(box && { typing: { box, at } }),
  }
}

type Moved<Held> = { steps: FormSteps<Held>; to: Step<Held> }

// One step back, from what the form holds now. Undefined with nothing to undo.
export function undone<Held>(
  { past, future }: FormSteps<Held>,
  now: Held
): Moved<Held> | undefined {
  const to = past.at(-1)

  return (
    to && {
      steps: {
        past: past.slice(0, -1),
        future: [...future, { held: now, field: to.field }],
      },
      to,
    }
  )
}

// The step that was undone last, again.
export function redone<Held>(
  { past, future }: FormSteps<Held>,
  now: Held
): Moved<Held> | undefined {
  const to = future.at(-1)

  return (
    to && {
      steps: {
        past: [...past, { held: now, field: to.field }].slice(-MOST_STEPS),
        future: future.slice(0, -1),
      },
      to,
    }
  )
}

// Every kept step as `change` gives it, such as with the IDs a save gave its new rows.
export const withEveryStep = <Held>(
  { past, future, typing }: FormSteps<Held>,
  change: (held: Held) => Held
): FormSteps<Held> => {
  const each = (step: Step<Held>) => ({ ...step, held: change(step.held) })

  return {
    past: past.map(each),
    future: future.map(each),
    ...(typing && { typing }),
  }
}

// Whether two answers are the same.
export const isSameAnswer = <Value>(one: Value, other: Value) =>
  one === other || JSON.stringify(one) === JSON.stringify(other)
