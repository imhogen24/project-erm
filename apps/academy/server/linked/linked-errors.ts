import { EngineError, type EngineErrorCode } from "@imhogen/engine/errors"
import { z } from "zod"

import { phaseCode } from "@/lib/phase-changes"
import type { Phase } from "@/lib/project-routes"

// What people see when a result cannot start a linked project.

export const ROUTE_NOT_OPEN = "Academy has no route for this result."

export const beingChanged = (phase: Phase) =>
  `${phaseCode(phase)} is open for a change. It must be approved again first.`

export const startedAlready = (resultId: string) =>
  `${resultId} has already started a project.`

export const noLongerAResult = (resultId: string) =>
  `${resultId} is no longer in the approved work. Reload the page.`

export const notStartable = (message: string) =>
  new EngineError("INVALID_STATE", message)

// Shown under the tick boxes of the form.
export const wrongStudents = (code: EngineErrorCode, message: string) =>
  new EngineError(code, message, {
    cause: new z.ZodError([
      { code: "custom", path: ["students"], message, input: undefined },
    ]),
  })

export const teamChanged = () =>
  wrongStudents("INVALID_INPUT", "The team changed. Reload the page.")
