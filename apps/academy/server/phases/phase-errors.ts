import { EngineError } from "@imhogen/engine/errors"

import { signerTitle, type SigningRole } from "@/lib/phase-signers"

// What people see when a phase cannot be signed, submitted or decided.

// In the words of whyShut (why-shut.ts).
export const phaseIsShut = (why: string) =>
  new EngineError("INVALID_STATE", why)

export const SCREENS_NOT_READY = "The screens of this phase are not ready yet."

export const screensNotReady = () =>
  new EngineError("INVALID_STATE", SCREENS_NOT_READY)

export const cannotSubmit = () =>
  new EngineError("INVALID_STATE", "This phase cannot be submitted yet.")

export const cannotSign = () =>
  new EngineError("INVALID_STATE", "This phase cannot be signed yet.")

export const nobodyIs = (roles: readonly SigningRole[]) =>
  `Nobody is ${signerTitle(roles)}. The project lead can give someone the role.`

export const roleIsVacant = (roles: readonly SigningRole[]) =>
  new EngineError("INVALID_STATE", nobodyIs(roles))

export const NO_CONFIRMED_SUPERVISOR = "Your supervisor is not confirmed yet."

export const NEW_SUPERVISOR_BEING_CHOSEN = "A new supervisor is being chosen."

export const notAcceptedYet = (supervisor: string) =>
  `${supervisor} has not accepted yet.`

export const noSupervisor = (why: string) =>
  new EngineError("INVALID_STATE", why)

export const workChanged = () =>
  new EngineError(
    "INVALID_STATE",
    "The work changed. Reload the page, then sign."
  )

export const signedAlready = () =>
  new EngineError("INVALID_STATE", "This was signed already.")

export const notTheSigner = (roles: readonly SigningRole[]) =>
  new EngineError("FORBIDDEN", `Only a ${signerTitle(roles)} can sign here.`)

export const notOnTheTeam = () =>
  new EngineError("FORBIDDEN", "Only a student on the team can do this.")

export const alreadySubmitted = () =>
  new EngineError("INVALID_STATE", "This phase was already submitted.")

export const alreadyDecided = () =>
  new EngineError("INVALID_STATE", "This phase was already decided.")

export const cannotApprove = (problems: readonly string[]) =>
  new EngineError(
    "INVALID_STATE",
    `This phase cannot be approved: ${problems.join(" ")}`
  )

export const onlySupervisorPutsBack = () =>
  new EngineError("FORBIDDEN", "Only the supervisor can put a version back.")

// In the words of lib/phase-results.ts and lib/phase-changes.ts.
export const passRefused = (message: string) =>
  new EngineError("INVALID_STATE", message)

// In the words of lib/phase-changes.ts.
export const changeRefused = (message: string) =>
  new EngineError("INVALID_STATE", message)

export const heldByOthers = (messages: readonly string[]) =>
  new EngineError("INVALID_STATE", messages.join(" "))
