import { describe, expect, it } from "vitest"

import { personName } from "./person-name"

const problem = (name: ReturnType<typeof personName>, value?: string) =>
  name.safeParse(value).error?.issues[0]?.message

describe("a person's name", () => {
  it("is as long as its app allows, once trimmed", () => {
    const name = personName({ min: 3, max: 5, tooShort: "Too short." })

    expect(problem(name)).toBe("Too short.")
    expect(problem(name, " ab ")).toBe("Too short.")
    expect(problem(name, "abcdef")).toBe("Use at most 5 characters.")
    expect(name.parse(" abc ")).toBe("abc")
    expect(name.parse(" abcde ")).toBe("abcde")
  })

  it("has no longest length when the app names none", () => {
    const name = personName({ min: 1, tooShort: "Enter your name." })

    expect(problem(name, " ")).toBe("Enter your name.")
    expect(problem(name, "K")).toBeUndefined()
    expect(problem(name, "a".repeat(500))).toBeUndefined()
  })
})
