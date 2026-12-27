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

const FIRST_PHASE = [
  "02A-P1.1",
  "02A-P1.2",
  "02A-P1.3",
  "02A-P1.4",
  "02A-P1.5",
  "02A-P1.6",
  "02A-P2.1",
  "02A-P2.2",
].map((id) => ["02A", id])

const MAP_PROCESS = ["03A-P1.1", "03A-P1.2", "03A-P1.3", "03A-P1.4"].map(
  (id) => ["03A", id]
)

const BUILT = [...FIRST_PHASE, ...MAP_PROCESS]

describe("the registered screens", () => {
  it("are the eight of 02A and the four of 03A in production, with their rights, and no sample", async () => {
    const { registered, listed, matrix } = await start("production")

    expect(registered).toEqual(BUILT)
    expect(listed).toEqual(registered)
    expect(Object.keys(matrix)).toEqual(BUILT.map(([, id]) => id))
  })

  it("have the samples of unfinished workbooks beside them in development and in tests", async () => {
    for (const environment of ["development", "test"] as const) {
      expect((await start(environment)).registered).toEqual([
        ...BUILT,
        ["02B", "S3"],
        ["02E", "S2"],
        ["03D", "S7"],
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
