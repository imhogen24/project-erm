import { beforeAll, describe, expect, it } from "vitest"

import { testApp } from "../testing/test-app"

import { isEngineError } from "../errors/engine-error"
import { defineTool } from "../tools/define-tool"
import { tools } from "../tools/registry"

import { brokenWorkflowRules, WorkflowMapError } from "./check"
import type { WorkbookMap } from "./map"
import {
  loadWorkflow,
  repeatsPerCycle,
  ToolNotAvailableError,
  waitsOn,
} from "./workflow"

// The route read from the test app's own map: F2 opens once F1 is locked.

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

const reversed: WorkbookMap[] = [
  {
    workbook: "book1",
    tools: [{ tool: "F2" }, { tool: "F1", after: { all: ["F2"] } }],
  },
]

describe("the test app's workflow", () => {
  it("checks the app's own map against its tools", () => {
    expect(
      brokenWorkflowRules(testApp.workflowMaps, tools.listTools())
    ).toEqual([])
  })

  it("finds a rule that waits for a tool the app does not have", () => {
    const broken: WorkbookMap[] = [
      {
        workbook: "book1",
        tools: [{ tool: "F1" }, { tool: "F2", after: { all: ["F9"] } }],
      },
    ]

    expect(brokenWorkflowRules(broken, tools.listTools())).toContain(
      "F2 waits for F9, which does not exist"
    )

    let refused: unknown

    try {
      loadWorkflow(broken)
    } catch (error) {
      refused = error
    }

    expect(refused).toBeInstanceOf(WorkflowMapError)
    expect(isEngineError(refused, "INVALID_STATE")).toBe(true)
  })

  it("reads what each tool waits for from the app's map", () => {
    expect(waitsOn("F2", "Standard")).toEqual(new Set(["F1"]))
    expect(waitsOn("F1", "Standard")).toEqual(new Set())
    expect(repeatsPerCycle("F2")).toBe(false)
  })

  it("puts a test's own map in force in place of the app's", () => {
    loadWorkflow(reversed)

    expect(waitsOn("F1", "Standard")).toEqual(new Set(["F2"]))

    loadWorkflow(testApp.workflowMaps)

    expect(waitsOn("F2", "Standard")).toEqual(new Set(["F1"]))
  })

  it("refuses a tool that cannot start with an engine error", () => {
    const error = new ToolNotAvailableError("F2 cannot be started")

    expect(isEngineError(error, "INVALID_STATE")).toBe(true)
    expect(error.message).toBe("F2 cannot be started")
  })
})
