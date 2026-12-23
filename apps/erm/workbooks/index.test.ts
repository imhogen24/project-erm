import { describe, expect, it } from "vitest"

import {
  brokenInheritedLinks,
  brokenReplacements,
  createToolRegistry,
} from "@imhogen/engine/tools/registry"
import { brokenPreviewSources } from "@/server/pdf/previews"
import { brokenWorkflowRules } from "@imhogen/engine/workflow/check"
import { workflowMaps } from "@/server/workflow/maps"

import { allTools, registerAllTools } from "./index"

describe("registered tools", () => {
  it("includes the example D1.1, found by its id", () => {
    const registry = createToolRegistry()

    registerAllTools(registry)

    expect(registry.getTool("D1.1")?.name).toBe("Client Email / Web Form")
  })

  it("gives D1.1 the attached files table", () => {
    const registry = createToolRegistry()

    registerAllTools(registry)

    expect(registry.getTool("D1.1")?.fields.map((field) => field.key)).toEqual([
      "attachedFiles",
    ])
  })

  it("registers every tool once, with no duplicate ids", () => {
    const registry = createToolRegistry()

    registerAllTools(registry)

    expect(registry.listTools()).toHaveLength(allTools.length)
  })

  it("has no inherited link that points nowhere", () => {
    const registry = createToolRegistry()

    registerAllTools(registry)

    expect(brokenInheritedLinks(registry.listTools())).toEqual([])
  })

  it("has no PDF preview of a tool or stored PDF that is not there", () => {
    const registry = createToolRegistry()

    registerAllTools(registry)

    expect(brokenPreviewSources(registry.listTools())).toEqual([])
  })

  it("has no tier variant that replaces a tool that is not there", () => {
    const registry = createToolRegistry()

    registerAllTools(registry)

    expect(brokenReplacements(registry.listTools())).toEqual([])
  })

  it("has a workflow map whose every tool, field and option exists", () => {
    const registry = createToolRegistry()

    registerAllTools(registry)

    expect(brokenWorkflowRules(workflowMaps, registry.listTools())).toEqual([])
  })
})
