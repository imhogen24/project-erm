import { afterEach, beforeAll, describe, expect, it } from "vitest"

import "../testing/test-app"

import type { JsonObject } from "../db/schema"
import { defineTool } from "../tools/define-tool"
import { tools } from "../tools/registry"

import { defineRecordHooks } from "./hooks"
import { signOffWaits } from "./signatures"

// The test app's F3: the Approver signs off each stage, in order.

beforeAll(() => {
  if (!tools.getTool("F3")) {
    tools.registerTool(
      defineTool({
        id: "F3",
        name: "Stages",
        workbook: "book1",
        fields: [
          {
            key: "stages",
            label: "Stages",
            type: "table",
            columns: [
              { key: "task", label: "Task", type: "text" },
              {
                key: "signOff",
                label: "Sign-off",
                type: "signature",
                signedBy: ["Approver"],
                inOrder: true,
              },
            ],
          },
        ],
      })
    )
  }
})

afterEach(() => {
  defineRecordHooks({})
})

const signed = { signedBy: "Ama Owusu", signedAt: "2026-12-23T09:00:00Z" }

const second = { field: "stages", row: 1, column: "signOff" }

describe("the test app's sign-offs", () => {
  it("waits for the row above when the column signs in order", () => {
    const payload: JsonObject = { stages: [{ task: "Cut" }, { task: "Weld" }] }

    expect(signOffWaits("F3", payload, second)).toMatch(/first$/)
  })

  it("can be given once the row above is signed and the app holds nothing", () => {
    const payload: JsonObject = {
      stages: [{ task: "Cut", signOff: signed }, { task: "Weld" }],
    }

    expect(signOffWaits("F3", payload, second)).toBeUndefined()
  })

  it("asks the app's hook whether one of its tools holds the sign-off", () => {
    defineRecordHooks({
      signOffHeld: (toolId, _payload, row) =>
        toolId === "F3" && row === 1 ? "Waits for the paint to dry" : undefined,
    })

    const payload: JsonObject = {
      stages: [{ task: "Cut", signOff: signed }, { task: "Weld" }],
    }

    expect(signOffWaits("F3", payload, second)).toBe(
      "Waits for the paint to dry"
    )
  })
})
