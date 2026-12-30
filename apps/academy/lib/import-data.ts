// What Import data says and takes, shared by the dialog and the server.

export const MAX_IMPORT_BYTES = 1024 * 1024

export const importMessages = {
  tooLarge: "This file is larger than 1 MB.",
  notOurs:
    "This is not a data file from Academy. Use Export, Data (JSON) to get one.",
  otherFormat: "This file has a format this version of Academy cannot read.",
  notRead: "The file could not be read. Choose it again.",
  notSaved: "Your latest changes are not saved yet. Close this and try again.",
  stale: "Someone else saved this screen. Check the file again.",
  noChange: "Nothing would change.",
}

// One part of a change: what it is called, unless the field's own name says it, the
// item of a grid it is under, what it says now and what it said before. "" is no answer.
export type ChangedCell = {
  label?: string
  under?: string
  now: string
  // Left out where there is nothing to compare, such as in a new row.
  was?: string
}

// What counts as one change: a value, a row, a file or the order of the rows.
export type AnswerChange = {
  // The row's name.
  name?: string
  // What happened to it as a whole, such as "New row" or "Replaced".
  note?: string
  cells: ChangedCell[]
}

export type FieldChanges = {
  field: string
  label: string
  changes: AnswerChange[]
}

export type NotTaken = { answer: string; why: string }

export type ToCorrect = { answer: string; problem: string }

export type ImportReport = {
  toCorrect: ToCorrect[]
  changes: FieldChanges[]
  notTaken: NotTaken[]
}

export type CheckAnswer =
  | (ImportReport & {
      status: "checked"
      // When the record was last saved, or that there is none yet.
      updatedAt: string | null
    })
  | { status: "stale" }
  | { status: "refused"; message: string }

export type SaveAnswer = { status: "saved" } | CheckAnswer

export const countChanges = (changes: readonly FieldChanges[]) =>
  changes.reduce((sum, field) => sum + field.changes.length, 0)
