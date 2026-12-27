import { EngineError } from "@imhogen/engine/errors"

import { STUDENT_CONTACT_MESSAGE } from "@/lib/account-details"
import { ON_STAFF_MESSAGE } from "@/lib/supervisor-fields"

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
  new EngineError("INVALID_INPUT", ON_STAFF_MESSAGE)

export const departmentListed = () =>
  new EngineError("INVALID_INPUT", "This department is already listed.")

export const associationListed = () =>
  new EngineError("INVALID_INPUT", "This association is already listed.")

export const alreadyContact = () =>
  new EngineError("INVALID_INPUT", "This person is already a contact here.")

export const studentContact = () =>
  new EngineError("INVALID_INPUT", STUDENT_CONTACT_MESSAGE)

export const addsThemselves = () =>
  new EngineError(
    "FORBIDDEN",
    "You cannot add yourself. Someone else at IMHOGEN adds you."
  )

export const addsThemselvesToList = () =>
  new EngineError(
    "FORBIDDEN",
    "You cannot add yourself. Ask IMHOGEN or another contact."
  )

export const alreadyOnList = () =>
  new EngineError("INVALID_INPUT", "This person is already on the list.")

// The same for a department or association that does not exist and one the
// person may not see or change.
export const groupNotFound = () =>
  new EngineError("NOT_FOUND", "Page not found")

// The same for a request that does not exist and one the person may not
// decide, so nobody can tell that a request exists.
export const requestNotFound = () =>
  new EngineError("NOT_FOUND", "Page not found")

export const choosesThemselves = () =>
  new EngineError("FORBIDDEN", "You cannot choose yourself.")

export const supervisesAlready = () =>
  new EngineError(
    "INVALID_INPUT",
    "This person is already this project's supervisor."
  )

export const invitedAlready = () =>
  new EngineError(
    "INVALID_INPUT",
    "This person was already invited and can still accept."
  )

export const supervisorChanged = () =>
  new EngineError(
    "INVALID_STATE",
    "The supervisor was already changed. Reload the page."
  )

const replacementRefused = (message: string) =>
  new EngineError("INVALID_STATE", message)

export const alreadyAsked = () =>
  replacementRefused("A replacement was already asked for.")

export const newOneChosen = () =>
  replacementRefused("A new supervisor was already chosen.")

export const cannotSuperviseNow = () =>
  replacementRefused(
    "This supervisor can no longer supervise, so someone else must be chosen."
  )

export const requestEnded = () =>
  replacementRefused("This request no longer waits.")

export const askedToStop = () =>
  replacementRefused(
    "This supervisor asked to stop, so someone else must be chosen."
  )
