import { EngineError } from "@imhogen/engine/errors"

import { changeMessages } from "@/lib/phase-changes"

// What people see when minutes cannot be read or written.

// The same for minutes that do not exist, those of another project or of a phase that
// was taken away, and a draft someone may not read.
export const minutesNotThere = () =>
  new EngineError("NOT_FOUND", "These minutes are not there.")

export const onlyReads = () =>
  new EngineError("FORBIDDEN", "You can only read minutes on this project.")

export const takesNoMinutes = () =>
  new EngineError("INVALID_STATE", "This phase takes no new minutes.")

export const setupIsDone = () =>
  new EngineError(
    "INVALID_STATE",
    "The setup is done. Write these minutes in a phase."
  )

export const hasFinalApproval = () =>
  new EngineError("INVALID_STATE", changeMessages.finalApproval)

export const noSuchForm = () =>
  new EngineError("INVALID_INPUT", "This form is not ready yet.")

export const notADraft = () =>
  new EngineError("INVALID_STATE", "These minutes are no draft any more.")

export const notYoursToDelete = () =>
  new EngineError(
    "FORBIDDEN",
    "Only whoever started these minutes and the Project Lead can delete them."
  )

// A save on an older copy.
export class StaleMinutesError extends EngineError {
  constructor() {
    super(
      "INVALID_STATE",
      "Someone else saved these minutes. Reload to see their changes."
    )
  }
}
