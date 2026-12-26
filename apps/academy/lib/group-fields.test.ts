import { describe, expect, it } from "vitest"

import {
  contactFields,
  departmentFields,
  type DepartmentFields,
} from "./group-fields"
import { universityName, universities } from "./universities"

const KNUST = universityName(universities[0]!)

const department = (more: Partial<DepartmentFields>) =>
  departmentFields.safeParse({
    university: KNUST,
    department: "Mechanical",
    emailDomains: "university.example",
    ...more,
  })

const messageOf = (result: ReturnType<typeof department>) =>
  result.error?.issues.map(({ message }) => message)

describe("a department's email domains", () => {
  it.each([
    ["@University.example, uni.example", ["university.example", "uni.example"]],
    [" st.knust.edu.gh ,, ", ["st.knust.edu.gh"]],
    ["uni.example,@UNI.example", ["uni.example"]],
  ])("%j is stored as %j", (typed, stored) => {
    expect(department({ emailDomains: typed }).data?.emailDomains).toEqual(
      stored
    )
  })

  it.each([
    "",
    " , ",
    "university",
    "name@university.edu",
    "https://university.edu",
    "uni.edu other.edu",
    "uni.edu, wrong",
    "-uni.edu",
    "uni.edu-",
    "uni.-edu",
    "uni..edu",
    "10.0.0.1",
  ])("%j is refused", (typed) => {
    expect(messageOf(department({ emailDomains: typed }))).toEqual([
      "Enter a domain, such as university.edu.",
    ])
  })
})

describe("a department's university", () => {
  it("is kept with one space between words", () => {
    expect(department({ university: " Test   Institute " }).data).toMatchObject(
      { university: "Test Institute" }
    )
  })

  it.each(["", "external engineering  team"])("is never %j", (university) => {
    expect(messageOf(department({ university }))).toEqual([
      "Choose the university, or type its name.",
    ])
  })
})

describe("a contact", () => {
  const contact = {
    name: "Prof. Akua Sarpong",
    email: "Department.Contact@University.example ",
    position: "department_contact",
    howChecked: "Called the department office",
  }

  it("has an email in lower case", () => {
    expect(contactFields.parse(contact).email).toBe(
      "department.contact@university.example"
    )
  })

  it.each([
    ["name", "Al"],
    ["name", "a".repeat(101)],
    ["email", "akua"],
    ["position", ""],
    ["howChecked", " "],
    ["howChecked", "a".repeat(301)],
  ])("is refused with the %s %j", (field, value) => {
    const { error } = contactFields.safeParse({ ...contact, [field]: value })

    expect(error?.issues.map(({ path }) => path)).toEqual([[field]])
  })
})
