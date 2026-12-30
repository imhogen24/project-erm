import { expect, it } from "vitest"

import {
  addsSearchWords,
  excludesMore,
  isClosedSearch,
  keepsSearchWords,
} from "./search-strings"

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

it.each([
  ['("solar thermal" OR "sun") AND biomass', true],
  ['"solar thermal" AND (biomass OR husk)', true],
  ['"solar thermal" OR biomass', false],
  ['"solar thermal" AND "biomass"', false],
  ['"Solar  Thermal" NOT biomass', false],
])("says whether %s adds words: %s", (after, isMore) => {
  expect(addsSearchWords('"solar thermal" AND biomass', after)).toBe(isMore)
})

it.each([
  ["solar NOT biomass NOT cassava", true],
  ["solar not biomass AND NOT (cassava)", true],
  ["solar NOT (biomass OR cassava)", false],
  ['solar NOT biomass AND "not dried"', false],
  ["solar NOT biomass AND nothing", false],
])("says whether %s excludes more: %s", (after, isMore) => {
  expect(excludesMore("solar NOT biomass", after)).toBe(isMore)
})
