import { describe, expect, it } from "vitest"

import { payloadChanges } from "./audit"

describe("payloadChanges", () => {
  it("gives one change for each field that differs", () => {
    expect(
      payloadChanges(
        { client: "Acme", units: 2, urgent: false },
        { client: "Acme", units: 3, urgent: true }
      )
    ).toEqual([
      { field: "payload.units", oldValue: 2, newValue: 3 },
      { field: "payload.urgent", oldValue: false, newValue: true },
    ])
  })

  it("gives null for the side a field is missing from", () => {
    expect(payloadChanges({ client: "Acme" }, { site: "Tema" })).toEqual([
      { field: "payload.client", oldValue: "Acme", newValue: null },
      { field: "payload.site", oldValue: null, newValue: "Tema" },
    ])
  })

  it("reads only the payload's own fields", () => {
    expect(payloadChanges({}, { toString: "a", constructor: "b" })).toEqual([
      { field: "payload.toString", oldValue: null, newValue: "a" },
      { field: "payload.constructor", oldValue: null, newValue: "b" },
    ])
  })

  // A tool definition has no nested fields, so this is checked on the diff
  // itself rather than through a saved record.
  it("treats an unchanged nested value as unchanged", () => {
    expect(
      payloadChanges(
        { contact: { name: "Ama", phone: "024" } },
        { contact: { name: "Ama", phone: "024" } }
      )
    ).toEqual([])
  })
})
