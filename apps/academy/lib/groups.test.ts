import { expect, it } from "vitest"

import { groupShortName } from "./groups"

const department = (university: string) =>
  groupShortName({
    kind: "department",
    university,
    department: "Mechanical",
    name: null,
  })

it("names a department with its university's initials, or its whole name", () => {
  expect(department("KNUST — Kwame Nkrumah Univ. of Science & Tech")).toBe(
    "Mechanical, KNUST"
  )
  expect(department("Ashesi University")).toBe("Mechanical, Ashesi University")
})

it("names an association by its name", () => {
  expect(
    groupShortName({
      kind: "association",
      university: null,
      department: null,
      name: "MechEng Student Assoc.",
    })
  ).toBe("MechEng Student Assoc.")
})
