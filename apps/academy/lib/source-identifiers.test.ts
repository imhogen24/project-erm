import { expect, it } from "vitest"

import { identifiersIn, sharedIdentifiers } from "./source-identifiers"

it.each([
  ["https://doi.org/10.1016/j.jfe.2021", "10.1016/j.jfe.2021"],
  ["doi:10.1016/j.jfe.2021.", "10.1016/j.jfe.2021"],
  ["HTTPS://DOI.ORG/10.1016/J.JFE.2021", "10.1016/j.jfe.2021"],
  ["Mash (J. Food Eng. 10.1016/j.jfe.2021)", "10.1016/j.jfe.2021"],
  ["[10.1016/j.jfe.2021], page 4", "10.1016/j.jfe.2021"],
  ["(10.1016/j.jfe.2021).", "10.1016/j.jfe.2021"],
  ["10.1016/S0021(99)00012", "10.1016/s0021(99)00012"],
  ["10.1016/0021-8634(99)", "10.1016/0021-8634(99)"],
  ["EP3418669A1 (2019)", "EP3418669"],
  ["EP3418669B1", "EP3418669"],
  ["CN109855312A (2019)", "CN109855312"],
  ["CN109855312B", "CN109855312"],
  ["US10123456", "US10123456"],
])("reads %s as %s", (text, identifier) => {
  expect(identifiersIn(text)).toEqual([identifier])
})

it.each([
  "CXS 176-1989",
  "TME-419",
  "ASABE S352.2 (2020)",
  "10.123/abc",
  "10.1016/",
  "EP34186",
  "EP34186691234567",
  "XEP3418669A1",
  "EP3418669A12",
])("finds nothing in %s", (text) => {
  expect(identifiersIn(text)).toEqual([])
})

it("names the rows of each identifier once, wherever it stands", () => {
  expect(
    sharedIdentifiers([
      { id: "LIT-01", texts: ["EP3418669A1 (2019)", "Dryer, 10.1016/a.1"] },
      { id: "LIT-02", texts: ["Office", "Dryer EP3418669B1, EP3418669A1"] },
      { id: "LIT-03", texts: ["Osei", "doi:10.1016/A.1"] },
      { id: "LIT-04", texts: ["Osei", "10.1016/a.2"] },
    ])
  ).toEqual([
    { identifier: "EP3418669", ids: ["LIT-01", "LIT-02"] },
    { identifier: "10.1016/a.1", ids: ["LIT-01", "LIT-03"] },
  ])
})
