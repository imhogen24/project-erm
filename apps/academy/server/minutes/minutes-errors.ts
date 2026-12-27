import { EngineError } from "@imhogen/engine/errors"

import {
  ALREADY_FINAL,
  ONLY_READS,
  setMeanwhile,
  type Stop,
} from "@/lib/minutes/steps"
import { changeMessages } from "@/lib/phase-changes"

// What people see when minutes cannot be read or written.

// The same for minutes that do not exist, those of another project or of a phase that
// was taken away, and a draft someone may not read.
export const minutesNotThere = () =>
  new EngineError("NOT_FOUND", "These minutes are not there.")

export const onlyReads = () => new EngineError("FORBIDDEN", ONLY_READS)

export const takesNoMinutes = () =>
  new EngineError("INVALID_STATE", "This phase takes no new minutes.")

export const setupIsDone = () =>
  new EngineError(
    "INVALID_STATE",
    "The setup is done. Write these minutes in a phase."
  )

export const hasFinalApproval = () =>
  new EngineError("INVALID_STATE", changeMessages.finalApproval)

// A save or a delete by someone whose page still shows a draft.
export class NoDraftError extends EngineError {
  constructor() {
    super("INVALID_STATE", ALREADY_FINAL)
  }
}

// What the rules of lib/minutes/steps.ts say.
export function assertMay(stop: Stop | undefined) {
  if (stop) {
    throw new EngineError(stop.code, stop.message)
  }
}

// A list picked on a page that shows an older answer. `now` is the one it has.
export class SetMeanwhileError extends EngineError {
  constructor(readonly now: string) {
    super("INVALID_STATE", setMeanwhile(now))
  }
}

export const rowNotThere = () =>
  new EngineError("NOT_FOUND", "This row is not there.")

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
