import { describe, expect, it } from "vitest"

import { inboxOf, isUniversityEmail } from "./email-address"

describe("the inbox of an address", () => {
  it.each([
    ["ama@x.example", "ama@x.example"],
    [" Ama+Sup@X.example ", "ama@x.example"],
    ["ama+a+b@x.example", "ama@x.example"],
    ["a.ma@x.example", "a.ma@x.example"],
  ])("of %s is %s", (email, inbox) => {
    expect(inboxOf(email)).toBe(inbox)
  })
})

describe("a university email", () => {
  it.each([
    ["kofi@university.example", true],
    ["Kofi@University.Example", true],
    ["kofi@st.university.example", false],
    ["kofi@myuniversity.example", false],
    ["kofi@university.example.com", false],
    ["kofi@mail.example", false],
  ])("%s: %s", (email, is) => {
    expect(
      isUniversityEmail(email, ["other.example", "university.example"])
    ).toBe(is)
  })
})
