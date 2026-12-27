import { getApp, isAppWorkbook } from "../app/app-definition"
import { EngineError } from "../errors/engine-error"
import type { AppServiceTrack } from "../register"

import { isKept } from "../fields/kept-ids"
import type { Field, RequestLink, ToolDefinition } from "./define-tool"

export class UnknownWorkbookError extends EngineError {
  constructor(message: string) {
    super("INVALID_INPUT", message)
  }
}

export class SignatureWithoutSignersError extends EngineError {
  constructor(message: string) {
    super("INVALID_INPUT", message)
  }
}

export type ToolRegistry = {
  registerTool: (tool: ToolDefinition) => void
  getTool: (id: string) => ToolDefinition | undefined
  listTools: (filter?: { workbook?: string }) => ToolDefinition[]
}

export function createToolRegistry(): ToolRegistry {
  const tools = new Map<string, ToolDefinition>()

  return {
    registerTool(tool) {
      if (!isAppWorkbook(tool.workbook)) {
        const { workbooks } = getApp()

        throw new UnknownWorkbookError(
          `${tool.id} is in workbook "${tool.workbook}", which is not one of ${workbooks[0]} to ${workbooks.at(-1)}`
        )
      }

      if (tools.has(tool.id)) {
        throw new EngineError(
          "INVALID_INPUT",
          `A tool with id ${tool.id} is already registered`
        )
      }

      // Without `signedBy` no one could sign the field, so the record could
      // never be approved.
      const unsignable = tool.fields.filter(
        (field) => field.type === "signature" && !field.signedBy
      )

      if (unsignable.length > 0) {
        throw new SignatureWithoutSignersError(
          `${tool.id} has signature fields with no signedBy roles: ${unsignable.map((field) => field.key).join(", ")}`
        )
      }

      tools.set(tool.id, tool)
    },
    getTool: (id) => tools.get(id),
    listTools: (filter) =>
      [...tools.values()].filter(
        (tool) =>
          filter?.workbook === undefined || tool.workbook === filter.workbook
      ),
  }
}

// The ERM's "wb04" is workbook 4. Only a registered tool is passed, so its
// workbook is always one of the app's.
export function workbookNumber(tool: ToolDefinition): number {
  return (
    getApp().workbooks.findIndex((workbook) => workbook === tool.workbook) + 1
  )
}

// The registry records are checked against. Each app registers its tools into
// it at start-up, such as the ERM's `registerAllTools(tools)` in
// workbooks/index.ts.
export const tools = createToolRegistry()

export const { registerTool, getTool, listTools } = tools

// Whether the track's website form holds the column.
function formHolds(track: AppServiceTrack, column: string) {
  return getApp().requestColumns[track].includes(column)
}

// One column for every track may be on any track's form, and is empty on the
// others. A column named for one track must be on that track's form.
function brokenRequestLink(where: string, { request }: RequestLink): string[] {
  const { tracks } = getApp()

  const columns = new Set(tracks.map((track) => request[track]))

  if (columns.size === 1) {
    const [column] = columns

    return tracks.some((track) => formHolds(track, request[track]))
      ? []
      : [`${where} inherits ${column}, which no website form has`]
  }

  return tracks
    .filter((track) => !formHolds(track, request[track]))
    .map(
      (track) =>
        `${where} inherits ${request[track]}, which the ${track} website form does not have`
    )
}

// Describes every `inherited` link, on a field or a table column, whose tool,
// field or column does not exist, or whose web form column no form has.
export function brokenInheritedLinks(tools: ToolDefinition[]): string[] {
  const byId = new Map(tools.map((tool) => [tool.id, tool]))
  const broken: string[] = []

  function check(where: string, link: Field["inherited"]) {
    if (!link) {
      return
    }

    if ("request" in link) {
      broken.push(...brokenRequestLink(where, link))

      return
    }

    const source = byId.get(link.tool)
    const field = source?.fields.find((entry) => entry.key === link.field)

    if (!source) {
      broken.push(`${where} inherits from ${link.tool}, which does not exist`)
    } else if (!field) {
      broken.push(
        `${where} inherits ${link.field}, which ${source.id} does not have`
      )
    } else if (
      link.column !== undefined &&
      !(
        field.type === "table" &&
        field.columns.some((entry) => entry.key === link.column)
      )
    ) {
      broken.push(
        `${where} inherits ${link.field}.${link.column}, which ${source.id} does not have`
      )
    }
  }

  for (const tool of tools) {
    for (const field of tool.fields) {
      check(`${tool.id}.${field.key}`, field.inherited)

      if (field.type === "table") {
        for (const column of field.columns) {
          check(`${tool.id}.${field.key}.${column.key}`, column.inherited)
        }
      }
    }
  }

  return broken
}

// Describes every tier variant whose replaced tool does not exist, or serves
// the same tier as the variant.
export function brokenReplacements(tools: ToolDefinition[]): string[] {
  const byId = new Map(tools.map((tool) => [tool.id, tool]))
  const broken: string[] = []

  for (const tool of tools) {
    if (!tool.replaces) {
      continue
    }

    const replaced = byId.get(tool.replaces)

    if (!replaced) {
      broken.push(`${tool.id} replaces ${tool.replaces}, which does not exist`)
    } else if (replaced.tier === tool.tier) {
      broken.push(
        `${tool.id} replaces ${replaced.id}, but both are Tier ${tool.tier} tools`
      )
    }
  }

  return broken
}

// Describes every single pick with `storesId` whose source tool, table or
// column does not exist or does not keep its IDs (`keptIn`).
export function brokenIdPicks(tools: ToolDefinition[]): string[] {
  const byId = new Map(tools.map((tool) => [tool.id, tool]))
  const broken: string[] = []

  for (const tool of tools) {
    for (const field of tool.fields) {
      if (field.type !== "table") {
        continue
      }

      for (const column of field.columns) {
        if (
          column.type !== "select" ||
          !column.storesId ||
          !Array.isArray(column.optionsFrom)
        ) {
          continue
        }

        const where = `${tool.id}.${field.key}.${column.key}`

        for (const source of column.optionsFrom) {
          if (source.tool === undefined) {
            broken.push(`${where} must pick from another screen`)
            continue
          }

          const target = byId.get(source.tool)

          const table = target?.fields.find(
            (entry) => entry.key === source.field
          )

          const idColumn =
            table?.type === "table"
              ? table.columns.find((entry) => entry.key === source.column)
              : undefined

          if (!target) {
            broken.push(
              `${where} picks IDs from ${source.tool}, which does not exist`
            )
          } else if (table?.type !== "table") {
            broken.push(
              `${where} picks IDs from ${source.tool}.${source.field}, which is not a table`
            )
          } else if (!idColumn || !isKept(idColumn)) {
            broken.push(
              `${where} picks IDs from ${source.tool}.${source.field}.${source.column}, which does not keep its IDs`
            )
          }
        }
      }
    }
  }

  return broken
}
