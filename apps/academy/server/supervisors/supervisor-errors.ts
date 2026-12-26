import { EngineError } from "@imhogen/engine/errors"

// What people see when a supervisor cannot be asked for or decided. An input
// error is `invalidInput`, as for a workspace.

export const STUDENT_MESSAGE =
  "This person cannot supervise. Their email, phone or account matches a student in Academy."

export const isAStudent = () =>
  new EngineError("INVALID_INPUT", STUDENT_MESSAGE)

export const onThisTeam = () =>
  new EngineError(
    "FORBIDDEN",
    "You are on this team, so someone else confirms its supervisor."
  )

export const confirmsThemselves = () =>
  new EngineError("FORBIDDEN", "You cannot confirm yourself.")

export const alreadyDecided = () =>
  new EngineError("INVALID_STATE", "This request was already decided.")

export const notOnStaff = () =>
  new EngineError(
    "INVALID_INPUT",
    "Confirm that this person is on the department's staff."
  )

// The same for a request that does not exist and one the person may not
// decide, so nobody can tell that a request exists.
export const requestNotFound = () =>
  new EngineError("NOT_FOUND", "Page not found")
