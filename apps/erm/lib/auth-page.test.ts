import { personName } from "@imhogen/engine/fields/person-name"
import { expect, it } from "vitest"

import { NAME_RULES } from "./auth-page"

it("the ERM takes a name of any length but none", () => {
  const name = personName(NAME_RULES)

  expect(name.safeParse("K").success).toBe(true)
  expect(name.safeParse("a".repeat(500)).success).toBe(true)
  expect(name.safeParse("  ").error?.issues[0]?.message).toBe(
    "Enter your name."
  )
})
