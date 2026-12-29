import { EngineError } from "@imhogen/engine/errors"

import { emailMessages, type EmailProblem } from "@/lib/project-emails/rules"

// Why an official email cannot be written, sent or read. None names an address or a text
// of the email.

const invalidState = (message: string) =>
  new EngineError("INVALID_STATE", message)

// The same for one that does not exist and one this person may not read.
export const emailNotFound = () =>
  new EngineError("NOT_FOUND", "Page not found")

export const onlyTheTeam = () =>
  new EngineError("FORBIDDEN", emailMessages.onlyTeam)

export const onlyLeaderSends = () =>
  new EngineError("FORBIDDEN", emailMessages.onlyLeader)

export const tooManyToday = () =>
  new EngineError("LIMIT_EXCEEDED", emailMessages.tooManyToday)

export const noSupervisor = () => invalidState(emailMessages.noSupervisor)

export const isBeingSent = () => invalidState(emailMessages.isSending)

export const tooLateToTry = () => invalidState(emailMessages.tooLate)

export const createdOtherwise = () =>
  invalidState(emailMessages.createdOtherwise)

export const incomplete = (problems: readonly EmailProblem[]) =>
  new EngineError("INVALID_INPUT", problems.map(({ line }) => line).join(" "))

// Somebody else saved the draft in between.
export class StaleEmailError extends EngineError {
  constructor() {
    super("INVALID_STATE", emailMessages.changed)
  }
}

// It is no draft any more.
export class NoDraftEmailError extends EngineError {
  constructor() {
    super("INVALID_STATE", emailMessages.noDraft)
  }
}
