// The approved work a chapter of the thesis may pick, by the codes it is stored by.
export type Offered = {
  parts: string[]
  files: string[]
  // Whether a pick is asked for: the chapter names phases, and they have parts.
  needsPart: boolean
}

// The column of a section and the field of the appendix that hold the picks.
export const PARTS_COLUMN = "approved"

export const FILES_FIELD = "attachments"

export const MOST_PARTS = 10

export const MOST_FILES = 20
