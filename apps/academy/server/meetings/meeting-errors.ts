import { EngineError } from "@imhogen/engine/errors"
import { z } from "zod"

import { meetingMessages } from "@/lib/meetings/fields"
import { invalidInput } from "@/server/workspaces/workspace-errors"

// What people see when a meeting cannot be read or changed.

// The same for a meeting that does not exist, one of another project, a planned one
// somebody may not read, and the pages of a project without meetings.
export const meetingNotThere = () =>
  new EngineError("NOT_FOUND", "Page not found")

export const mayNotPlan = () =>
  new EngineError(
    "FORBIDDEN",
    "Only the project leader or the supervisor can do this."
  )

export const changedMeanwhile = () =>
  new EngineError(
    "INVALID_STATE",
    "Someone else changed this meeting. Reload to see it."
  )

export const isCancelled = () =>
  new EngineError("INVALID_STATE", "This meeting is cancelled.")

export const meetingStarted = () =>
  new EngineError("INVALID_STATE", "This meeting has started.")

// Sent again by a dialog whose first answer was lost, with other fields than were saved.
export const plannedOtherwise = () =>
  new EngineError(
    "INVALID_STATE",
    "This meeting is planned already. Reload to see it."
  )

export const startPassed = () =>
  new EngineError("INVALID_STATE", meetingMessages.startPassed)

export const noNewMinutes = () =>
  new EngineError("INVALID_STATE", meetingMessages.noNewMinutes)

export const wrongPeople = (message: string) =>
  new EngineError("INVALID_STATE", message)

// The same mistakes under their field of the dialog.
export const wrongField = (field: string, message: string) =>
  invalidInput(
    new z.ZodError([
      { code: "custom", path: [field], message, input: undefined },
    ])
  )
