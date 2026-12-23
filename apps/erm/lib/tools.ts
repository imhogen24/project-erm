// The ERM's engine setup: its app definition, its tools and its record hooks.
// Next.js gives each route its own copy of the modules, so every screen,
// action and job that works records imports this first, and the hooks run
// beside the tools registered with them. instrumentation.ts also loads it as
// the server starts. server/ cannot import workbooks/, so the app side does it.
import "@/server/app-definition"
import "@/server/records/hooks"

import {
  getTool,
  listTools,
  registerTool,
} from "@imhogen/engine/tools/registry"

import { allTools } from "@/workbooks"

// Puts every workbook tool into the registry that record writes are checked
// against. It is safe to call again: a tool already there is left alone, so a
// reload or a second screen never registers one twice.
export function ensureToolsRegistered() {
  for (const tool of allTools) {
    if (!getTool(tool.id)) {
      registerTool(tool)
    }
  }
}

ensureToolsRegistered()

export const registeredTools = listTools()
