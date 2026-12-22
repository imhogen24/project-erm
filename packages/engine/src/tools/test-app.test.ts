import { describe, expect, it } from "vitest"

import "../testing/test-app"

import { isEngineError } from "../errors/engine-error"
import { catalogOf, servesTrack, tracksOf } from "../workflow/tracks"

import { defineTool, type ToolInput } from "./define-tool"
import {
  brokenInheritedLinks,
  createToolRegistry,
  UnknownWorkbookError,
  workbookNumber,
} from "./registry"

// The engine on its own: the test app's two roles, one track and two tools.

const form: ToolInput = {
  id: "F1",
  name: "Request form",
  workbook: "book1",
  fields: [
    {
      key: "name",
      label: "Name",
      type: "text",
      inherited: { request: "name" },
    },
    { key: "number", label: "Number", type: "text", systemFilled: true },
  ],
}

const approval: ToolInput = {
  id: "F2",
  name: "Approval",
  workbook: "book1",
  tier: "standard",
  fields: [
    {
      key: "name",
      label: "Name",
      type: "text",
      inherited: { tool: "F1", field: "name" },
    },
    {
      key: "sign",
      label: "Signature",
      type: "signature",
      signedBy: ["Approver"],
    },
  ],
}

describe("an app's own tools", () => {
  it("defines and registers them", () => {
    const registry = createToolRegistry()

    registry.registerTool(defineTool(form))
    registry.registerTool(defineTool(approval))

    expect(
      registry.listTools({ workbook: "book1" }).map((tool) => tool.id)
    ).toEqual(["F1", "F2"])
    expect(workbookNumber(registry.getTool("F2")!)).toBe(1)
  })

  it("names a request column on the app's every track", () => {
    const tool = defineTool(form)

    expect(tool.fields[0]?.inherited).toEqual({
      request: { Standard: "name" },
    })
    expect(brokenInheritedLinks([tool, defineTool(approval)])).toEqual([])
  })

  it("finds a request column that the app's form does not hold", () => {
    const tool = defineTool({
      ...form,
      fields: [
        {
          key: "phone",
          label: "Phone",
          type: "text",
          inherited: { request: "phone" },
        },
      ],
    })

    expect(brokenInheritedLinks([tool])).toEqual([
      "F1.phone inherits phone, which no website form has",
    ])
  })

  it("refuses a role the app does not have", () => {
    expect(() =>
      defineTool({
        ...approval,
        fields: [
          {
            key: "sign",
            label: "Signature",
            type: "signature",
            signedBy: ["PM"],
          },
        ],
      })
    ).toThrow("Not one of the app's roles")
  })

  it("refuses a tier and a sequence the app does not have", () => {
    expect(() => defineTool({ ...form, tier: 1 })).toThrow()

    expect(() =>
      defineTool({
        ...form,
        fields: [
          {
            key: "number",
            label: "Number",
            type: "text",
            systemFilled: true,
            issuedFrom: "receipt",
          },
        ],
      })
    ).toThrow("names one of the app's sequences")

    expect(() =>
      defineTool({
        ...form,
        fields: [
          {
            key: "number",
            label: "Number",
            type: "text",
            systemFilled: true,
            issuedFrom: "invoice",
          },
        ],
      })
    ).not.toThrow()
  })

  it("refuses a workbook the app does not have", () => {
    let error: unknown

    try {
      createToolRegistry().registerTool(
        defineTool({ ...form, workbook: "book9" })
      )
    } catch (caught) {
      error = caught
    }

    expect(error).toBeInstanceOf(UnknownWorkbookError)
    expect(isEngineError(error, "INVALID_INPUT")).toBe(true)
    expect(error).toHaveProperty(
      "message",
      'F1 is in workbook "book9", which is not one of book1 to book1'
    )
  })

  it("puts a tool on the track its tier names", () => {
    const both = defineTool(form)
    const standard = defineTool(approval)

    expect(servesTrack(both, "Standard")).toBe(true)
    expect(servesTrack(standard, "Standard")).toBe(true)
    expect(tracksOf(standard)).toEqual(["Standard"])
    expect(catalogOf([both, standard]).onTrack("F2", "Standard")).toBe("F2")
  })
})
