import { beforeAll, describe, expect, it } from "vitest"

import "../testing/test-app"

import { isEngineError } from "../errors/engine-error"
import { defineTool } from "../tools/define-tool"
import { tools } from "../tools/registry"

import {
  accessRow,
  everyProjectRoles,
  mayRequestChange,
  PermissionDeniedError,
  roleAllows,
  writingRoles,
} from "./permissions"

// The engine's checks read the test app's own matrix: the Writer fills in F1,
// which the Approver only reads; the Approver approves F2 and writes it too.

beforeAll(() => {
  for (const id of ["F1", "F2"]) {
    if (!tools.getTool(id)) {
      tools.registerTool(
        defineTool({
          id,
          name: id,
          workbook: "book1",
          fields: [{ key: "note", label: "Note", type: "text" }],
        })
      )
    }
  }
})

describe("the test app's permissions", () => {
  it("reads each role's access from the app's matrix", () => {
    expect(accessRow("F1")).toEqual({ Writer: "RW", Approver: "RO" })
    expect(accessRow("F9")).toBeUndefined()
  })

  it("lets a role do what its access grants, and nothing on an unknown tool", () => {
    expect(roleAllows(["Writer"], "F1", "write")).toBe(true)
    expect(roleAllows(["Approver"], "F1", "write")).toBe(false)
    expect(roleAllows(["Approver"], "F2", "approve")).toBe(true)
    expect(roleAllows(["Writer"], "F2", "approve")).toBe(false)
    expect(roleAllows(["Writer", "Approver"], "F9", "read")).toBe(false)
  })

  it("adds the app's extra writers and change requesters", () => {
    expect(roleAllows(["Approver"], "F2", "write")).toBe(true)
    expect(writingRoles("F2")).toEqual(["Approver"])
    expect(writingRoles("F1")).toEqual(["Writer"])
    expect(mayRequestChange(["Approver"], "F1")).toBe(true)
    expect(mayRequestChange(["Writer"], "F2")).toBe(false)
  })

  it("has no company-wide role that counts on every project", () => {
    expect(everyProjectRoles()).toEqual([])
  })

  it("refuses with a FORBIDDEN engine error", () => {
    const error = new PermissionDeniedError("Not yours")

    expect(isEngineError(error, "FORBIDDEN")).toBe(true)
    expect(error.message).toBe("Not yours")
  })
})
