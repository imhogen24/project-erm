import { EngineError } from "@imhogen/engine/errors"
import { expect, it } from "vitest"
import { z } from "zod"

import { invalidInput } from "@/server/workspaces/workspace-errors"

import { refusalOf } from "./refusal"

const refused = (schema: z.ZodType, given: { name?: string } | undefined) =>
  refusalOf(invalidInput(schema.safeParse(given).error!))

it("puts what is wrong with a form's field under that field", () => {
  expect(refused(z.object({ name: z.string("Name it.") }), {})).toEqual({
    message: undefined,
    errors: { name: ["Name it."] },
  })
})

it("says what is wrong with a single value for the whole form", () => {
  expect(refused(z.string("Enter their title."), undefined)).toEqual({
    message: "Enter their title.",
    errors: {},
  })
})

it("passes on an engine's message, and answers nothing for a fault", () => {
  expect(refusalOf(new EngineError("INVALID_STATE", "Decided."))).toEqual({
    message: "Decided.",
    errors: {},
  })
  expect(refusalOf(new Error("broken"))).toBeUndefined()
})
