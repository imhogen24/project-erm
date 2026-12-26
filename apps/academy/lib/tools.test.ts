import { getApp } from "@imhogen/engine/app-definition"
import { afterEach, describe, expect, it, vi } from "vitest"

import { studentRoles } from "@/db/schema"

afterEach(() => {
  vi.unstubAllEnvs()
  vi.resetModules()
})

// As a server starts: every module is read again.
async function start(environment: "production" | "development" | "test") {
  vi.resetModules()
  vi.stubEnv("NODE_ENV", environment)

  const { registeredTools } = await import("./tools")
  const { workbookTools } = await import("@/server/workbook-tools")

  return {
    registered: registeredTools.map(({ id, workbook }) => [workbook, id]),
    listed: Object.entries(workbookTools).flatMap(([workbook, ids]) =>
      ids.map((id) => [workbook, id])
    ),
    matrix: getApp().access.matrix,
  }
}

const NOT_IN_PRODUCTION = [
  "02A-P1.1",
  "02A-P1.2",
  "02A-P2.1",
  "02A-P2.2",
  "S2",
  "S3",
  "S4",
  "S5",
]

describe("the screens of an unfinished workbook, and the samples", () => {
  it("are not there in production, and nobody has a right to one", async () => {
    const { registered, listed, matrix } = await start("production")
    const ids = registered.map(([, id]) => id)

    expect(ids.filter((id) => NOT_IN_PRODUCTION.includes(id!))).toEqual([])
    expect(listed).toEqual(registered)
    expect(registered).toEqual([])
    expect(Object.keys(matrix)).toEqual(ids)
  })

  it("are there in development and in tests", async () => {
    for (const environment of ["development", "test"] as const) {
      expect((await start(environment)).registered).toEqual([
        ["02A", "02A-P1.1"],
        ["02A", "02A-P1.2"],
        ["02A", "02A-P2.1"],
        ["02A", "02A-P2.2"],
        ["02A", "S2"],
        ["02B", "S3"],
        ["04E", "S4"],
        ["04F", "S5"],
      ])
    }
  })
})

describe("every screen", () => {
  it("is listed under its own workbook, which gives its permissions", async () => {
    const { registered, listed, matrix } = await start("test")

    expect(listed).toEqual(registered)

    for (const [, id] of registered) {
      expect(matrix[id!]).toEqual({
        ...Object.fromEntries(studentRoles.map((role) => [role, "RW"])),
        SUP: "RA",
        Observer: "RO",
        Mentor: "RO",
      })
    }
  })
})
