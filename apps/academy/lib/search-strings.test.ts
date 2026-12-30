import { expect, it } from "vitest"

import { isClosedSearch, keepsSearchWords } from "./search-strings"

it.each([
  ['("a" OR "b") AND c', true],
  ['"a (b" AND c', true],
  ["“a” AND (b)", true],
  ['("a" OR "b"', false],
  ['"a" OR "b")', false],
  [')"a"(', false],
  ['("a" OR "b)', false],
])("says whether %s closes: %s", (search, isClosed) => {
  expect(isClosedSearch(search)).toBe(isClosed)
})

it.each([
  ['("solar  thermal" OR "sun") AND biomass', true],
  ['"Solar Thermal" and BIOMASS', true],
  ['"solar collector" AND biomass', false],
  ['"solar thermal collector" AND biomass', false],
  ["solar thermal AND biomass", false],
  ['"solar thermal" AND fuel', false],
])("says whether %s keeps the words: %s", (after, isKept) => {
  expect(keepsSearchWords('"solar thermal" AND biomass', after)).toBe(isKept)
})
