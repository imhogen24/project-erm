import { expect, it } from "vitest"

import { faceInitials } from "@/lib/face-initials"

it.each([
  ["Ama Owusu", "AO"],
  ["Dr. K. Mensah-Bonsu", "KM"],
  ["Prof. Akua Sarpong", "AS"],
  ["Prof. Dr. Ing. Kojo Antwi", "KA"],
  // Names that only begin like a title.
  ["Drusilla Appiah", "DA"],
  ["Dr", "D"],
  ["", "?"],
])("the face of %s says %s", (name, initials) => {
  expect(faceInitials(name)).toBe(initials)
})
