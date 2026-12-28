// Academy's engine setup: its app definition, its tools and its record hooks.
// Next.js gives each route its own copy of the modules, so every screen, action
// and job that uses the engine imports this first. instrumentation.ts also loads
// it as the server starts.
import "@/server/app-definition"

import { defineRecordHooks } from "@imhogen/engine/records/hooks"
import { readPayload } from "@imhogen/engine/records/inherited"
import {
  getTool,
  listTools,
  registerTool,
} from "@imhogen/engine/tools/registry"
import { eq } from "drizzle-orm"

import { projects } from "@/db/schema"
import { followsAnother, withFollowedRows } from "@/lib/followed-rows"
import { hasProblemRules, problemsIn } from "@/lib/live-values"
import { hasRouteRows, unneededRowsOf } from "@/lib/needed-rows"
import { limitsOfPhase } from "@/server/limits/limits-of-phase"
import { aroundScreen } from "@/server/phases/around-screen"
import { phaseStatesOf } from "@/server/phases/phase-states"
import { offeredTo } from "@/server/thesis/offered-work"
import { allTools } from "@/workbooks"

defineRecordHooks({
  // A route without a phase has nothing to say about it.
  unneededRows: async (database, { projectId, toolId }) => {
    if (!hasRouteRows(toolId)) {
      return new Map()
    }

    const [project] = await database
      .select({ track: projects.serviceTrack })
      .from(projects)
      .where(eq(projects.id, projectId))

    return project ? unneededRowsOf(toolId, project.track) : new Map()
  },
  // So a station that was removed stops no submission, and one nobody timed does.
  answersToSubmit: async (database, { projectId, toolId, payload }) => {
    const tool = getTool(toolId)

    if (!tool || !followsAnother(tool)) {
      return payload
    }

    const { records, approvedWork, given } = await aroundScreen(database, {
      projectId,
      toolId,
    })

    return withFollowedRows(
      tool,
      payload,
      records,
      approvedWork?.records,
      given
    )
  },
  submitProblems: async (
    database,
    { projectId, toolId, cycle, state, payload }
  ) => {
    if (!hasProblemRules(toolId)) {
      return []
    }

    const phase = (await phaseStatesOf(database, [projectId])).find(
      ({ workbook }) => workbook === getTool(toolId)?.workbook
    )

    // The limits its phase follows, so one changed after the approval makes nothing
    // wrong in it.
    const limits = phase && (await limitsOfPhase(database, phase))

    // The engine calls this hook before it freezes inherited values on submit.
    const shown = await readPayload(database, {
      projectId,
      toolId,
      cycle,
      state,
      payload,
    })

    return problemsIn(toolId, shown, {
      ...(await aroundScreen(database, { projectId, toolId, limits })),
      offered: await offeredTo(database, projectId, toolId),
    })
  },
})

// Safe to load again: a tool already there is left alone, so a reload or a
// second screen never registers one twice.
for (const tool of allTools) {
  if (!getTool(tool.id)) {
    registerTool(tool)
  }
}

export const registeredTools = listTools()
