// Academy's engine setup: its app definition, its tools and its record hooks.
// Next.js gives each route its own copy of the modules, so every screen, action
// and job that uses the engine imports this first. instrumentation.ts also loads
// it as the server starts.
import "@/server/app-definition"

import { defineRecordHooks } from "@imhogen/engine/records/hooks"
import {
  getTool,
  listTools,
  registerTool,
} from "@imhogen/engine/tools/registry"

import { problemsIn } from "@/lib/live-values"
import { aroundScreen } from "@/server/phases/around-screen"
import { allTools } from "@/workbooks"

defineRecordHooks({
  submitProblems: async (database, { projectId, toolId, payload }) =>
    problemsIn(
      toolId,
      payload,
      await aroundScreen(database, { projectId, toolId })
    ),
})

// Safe to load again: a tool already there is left alone, so a reload or a
// second screen never registers one twice.
for (const tool of allTools) {
  if (!getTool(tool.id)) {
    registerTool(tool)
  }
}

export const registeredTools = listTools()
