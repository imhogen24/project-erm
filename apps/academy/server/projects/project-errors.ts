import { EngineError } from "@imhogen/engine/errors"
import { z } from "zod"

import type { DateError } from "@/lib/project-calendar"
import { notActiveRefusal } from "@/lib/screen-refusals"
import { invalidInput } from "@/server/workspaces/workspace-errors"

// What people see when a project cannot be changed. A wrong answer in a form is
// `invalidInput`, as for a workspace.

// The same for a project that does not exist and one the person holds no role
// on, so nobody can tell that a project exists.
export const projectNotFound = () =>
  new EngineError("NOT_FOUND", "Page not found")

export const projectNotActive = (project?: { status?: string }) =>
  new EngineError("INVALID_STATE", notActiveRefusal(project?.status))

export const notTheLeader = () =>
  new EngineError("FORBIDDEN", "Only the Project Lead can do this.")

export const notAStudent = () =>
  new EngineError("FORBIDDEN", "Only a student can start a project.")

export const formChanged = () =>
  new EngineError("INVALID_STATE", "The form changed. Reload the page.")

export const keepsItsRoute = () =>
  new EngineError("INVALID_STATE", "A linked project keeps its route.")

export const formIsFixed = () =>
  new EngineError(
    "INVALID_STATE",
    "The first phase has been submitted, so the form cannot change."
  )

export const calendarChanged = () =>
  new EngineError("INVALID_STATE", "The calendar changed. Reload the page.")

export const notConfirmedYet = () =>
  new EngineError("FORBIDDEN", "You are not confirmed as the supervisor yet.")

export const supervisorNotReady = () =>
  new EngineError(
    "INVALID_STATE",
    "Your supervisor must accept and be confirmed first."
  )

export const onProjectAlready = () =>
  new EngineError(
    "INVALID_INPUT",
    "This person is on the project or invited already."
  )

export const isTheSupervisor = () =>
  new EngineError(
    "INVALID_INPUT",
    "This is the supervisor's email. A supervisor cannot be a student on the team."
  )

export const tooManyInvitations = (most: number) =>
  new EngineError(
    "LIMIT_EXCEEDED",
    `You have sent ${most} invitations today. Try again tomorrow.`
  )

export const sentToday = () =>
  new EngineError("INVALID_STATE", "This was sent today already.")

export const isALecturer = () =>
  new EngineError(
    "FORBIDDEN",
    "This account is a lecturer's. Ask the leader to invite your student email."
  )

export const invitationClosed = () =>
  new EngineError("INVALID_STATE", "This invitation is no longer open.")

export const supervisorIsFixed = () =>
  new EngineError(
    "INVALID_STATE",
    "The first phase is open, so the supervisor cannot be changed here."
  )

export const namesNoLeader = () =>
  new EngineError(
    "FORBIDDEN",
    "Only the confirmed supervisor can name a new leader."
  )

export const cannotLeave = () =>
  new EngineError(
    "FORBIDDEN",
    "The Project Lead and the supervisor cannot leave the project."
  )

// Wrong answers the form alone could not see, each shown under its field.
export function assertNoErrors(errors: readonly DateError[]): void {
  if (errors.length > 0) {
    throw invalidInput(
      new z.ZodError(
        errors.map(({ field, message }) => ({
          code: "custom",
          path: [field],
          message,
          input: undefined,
        }))
      )
    )
  }
}

export const wrongField = (field: string, message: string) =>
  invalidInput(
    new z.ZodError([
      { code: "custom", path: [field], message, input: undefined },
    ])
  )
