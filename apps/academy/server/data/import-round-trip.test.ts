import type { JsonObject } from "@imhogen/engine/db/schema"
import { fileReference } from "@imhogen/engine/fields/file-reference"
import {
  withGivenIds,
  withoutUnusedCells,
} from "@imhogen/engine/records/kept-ids"
import { currentRecordId } from "@imhogen/engine/records/screen"
import {
  isWritten,
  type Column,
  type Field,
} from "@imhogen/engine/tools/define-tool"
import { getTool } from "@imhogen/engine/tools/registry"
import { and, eq } from "drizzle-orm"
import { afterAll, beforeEach, expect, it, vi } from "vitest"

import {
  files,
  projectPhases,
  projects,
  toolRecords,
  workspaces,
} from "@/db/schema"
import { tableOf } from "@/lib/gate"
import { approvedScreensRead } from "@/lib/live-values"
import { phaseOfRoute, routes } from "@/lib/project-routes"
import { registeredTools } from "@/lib/tools"
import { createReviewWorld, type Team } from "@/server/phases/testing"
import { NOW } from "@/server/projects/testing"

import { checkImport } from "./import-screen"
import { screenDataFile } from "./screen-data"

// Each screen takes a project of its own.
vi.setConfig({ testTimeout: 30_000 })

const world = createReviewWorld()

const { database, ctx } = world

let team: Team

beforeEach(async () => {
  team = await world.setUp()
})

afterAll(async () => {
  await database.pool.end()
})

async function upload(name: string, contentType: string) {
  const [file] = await database
    .insert(files)
    .values({
      key: `round-trip-${name}-${crypto.randomUUID()}`,
      name,
      contentType,
      storage: "uploadthing",
      size: 2048,
      uploadedBy: team.kwaku,
      projectId: team.id,
    })
    .returning()

  return fileReference(file!.id)
}

type Uploads = { scene: string; image: string; pdf: string }

// An answer the screen itself takes, in everything a person fills in.
function answerOf(each: Field | Column, uploads: Uploads): JsonObject[string] {
  const drawing = { scene: uploads.scene, image: uploads.image }

  switch (each.type) {
    case "number":
    case "currency":
    case "percentage": {
      return 2
    }

    case "boolean": {
      return true
    }

    case "date": {
      return "2026-01-05"
    }

    case "time": {
      return "09:30"
    }

    case "fileLink": {
      return uploads.pdf
    }

    case "drawing": {
      return drawing
    }

    case "select": {
      const system = each.systemOptions ?? []

      return each.options.find((option) => !system.includes(option)) ?? "x"
    }

    case "list": {
      return [1, 2].map((number) =>
        Object.fromEntries(
          each.fields.map(({ key, type }) => [
            key,
            type === "drawing" ? drawing : `Item ${number}`,
          ])
        )
      )
    }

    case "table": {
      const written = each.columns.filter(
        (column) => isWritten(column) && !column.systemWhen
      )

      const row = (index: number): JsonObject => ({
        ...Object.fromEntries(
          written.map((column) => [
            column.key,
            column.type === "text" || column.type === "longText"
              ? `${column.label} ${index + 1}`
              : answerOf(column, uploads),
          ])
        ),
        ...each.fixedRows?.[index],
        ...(each.rowsFrom && { [each.rowsFrom.keyedBy]: "x" }),
      })

      const count = each.rowsFrom ? 1 : (each.fixedRows?.length ?? 2)

      return Array.from({ length: count }, (_, index) => row(index))
    }

    default: {
      return "Some text"
    }
  }
}

// The one row a followed table has in these tests, or one of a screen with no answers.
const sourceRow = (tool: string, table: string, fields: readonly Field[]) =>
  fields.some(
    (field) =>
      field.type === "table" &&
      field.rowsFrom?.tool === tool &&
      field.rowsFrom.field === table
  )
    ? "x"
    : "Y1"

// The grids, once the rows they follow have their IDs.
function gridsOver(fields: readonly Field[], values: JsonObject): JsonObject {
  return Object.fromEntries(
    fields.flatMap((field) => {
      if (field.type !== "itemGrid") {
        return []
      }

      const { itemsFrom, rows, before, after } = field

      const item = itemsFrom.tool
        ? "X1"
        : String(tableOf(values, itemsFrom.field)[0]?.[itemsFrom.column])

      const row =
        "from" in rows
          ? rows.from.tool
            ? sourceRow(rows.from.tool, rows.from.field, fields)
            : String(tableOf(values, rows.from.field)[0]?.[rows.from.column])
          : "1"

      const own = [...before, ...after].flatMap(({ key, type }) =>
        type === "worked"
          ? []
          : [[key, type === "percentage" ? 50 : "x"] as const]
      )

      const cells = field.cells.flatMap((cell) => {
        if (cell.type === "worked") {
          return []
        }

        return [
          [
            cell.key,
            cell.type === "pick" ? { letter: "A", text: "x" } : cell.max,
          ] as const,
        ]
      })

      return cells.length === 0 && own.length === 0
        ? []
        : [
            [
              field.key,
              {
                own: own.length > 0 ? { [row]: Object.fromEntries(own) } : {},
                cells: { [item]: { [row]: Object.fromEntries(cells) } },
              },
            ] as const,
          ]
    })
  )
}

const putPayload = (toolId: string, payload: JsonObject, isLocked = false) =>
  database
    .update(toolRecords)
    .set({ payload, ...(isLocked && { state: "locked" }) })
    .where(
      and(eq(toolRecords.projectId, team.id), eq(toolRecords.toolId, toolId))
    )

it.each(registeredTools.map(({ id }) => id))(
  "loading the export of %s back changes nothing",
  async (toolId) => {
    const tool = getTool(toolId)!

    const { track } = Object.entries(routes)
      .map(([, route]) => route)
      .findLast(({ track: of }) => phaseOfRoute(of, tool.workbook))!

    await database
      .update(projects)
      .set({ serviceTrack: track })
      .where(eq(projects.id, team.id))
    await database
      .update(workspaces)
      .set({ plan: "capstone_pro" })
      .where(eq(workspaces.id, team.workspace))
    await database
      .insert(projectPhases)
      .values({
        projectId: team.id,
        workbook: phaseOfRoute(track, tool.workbook)!.workbook,
        openedAt: NOW,
      })
      .onConflictDoNothing()

    await world.save(team, team.kwaku, toolId, {})

    // A table that follows another screen has only the rows that screen has.
    for (const field of tool.fields) {
      const from = field.type === "table" ? field.rowsFrom : undefined

      if (from?.tool) {
        const isApproved = approvedScreensRead(toolId).includes(from.tool)

        await world.save(team, team.kwaku, from.tool, {})
        await putPayload(
          from.tool,
          {
            // The items of its grids, where that screen has those too.
            ...Object.fromEntries(
              tool.fields.flatMap((grid) =>
                grid.type === "itemGrid" && grid.itemsFrom.tool === from.tool
                  ? [
                      [
                        grid.itemsFrom.field,
                        [{ [grid.itemsFrom.column]: "X1" }],
                      ] as const,
                    ]
                  : []
              )
            ),
            [from.field]: [{ [from.keyedBy]: "x" }],
          },
          isApproved
        )

        if (isApproved) {
          await database
            .update(projectPhases)
            .set({ state: "approved", approvedAt: NOW })
            .where(
              and(
                eq(projectPhases.projectId, team.id),
                eq(
                  projectPhases.workbook,
                  phaseOfRoute(track, getTool(from.tool)!.workbook)!.workbook
                )
              )
            )
        }
      }
    }

    const uploads = {
      scene: await upload("canvas.json", "application/json"),
      image: await upload("canvas.png", "image/png"),
      pdf: await upload("slides.pdf", "application/pdf"),
    }

    const answers = Object.fromEntries(
      tool.fields.flatMap((field) =>
        !isWritten(field) ||
        field.type === "itemGrid" ||
        (field.type === "table" && (field.readOnly || field.workedOut))
          ? []
          : [[field.key, answerOf(field, uploads)] as const]
      )
    )

    // As a save keeps them.
    const given = withGivenIds(
      toolId,
      undefined,
      withoutUnusedCells(toolId, answers)
    )

    await putPayload(toolId, { ...given, ...gridsOver(tool.fields, given) })

    const recordId = (await currentRecordId(database, team.id, toolId))!
    const asked = { ctx: ctx(team.kwaku), input: { recordId } }
    const content = (await screenDataFile(asked)).content.toString("utf8")

    // The answers are there at all.
    expect(Object.keys(JSON.parse(content).payload).length).toBeGreaterThan(0)

    expect(
      await checkImport({
        ctx: ctx(team.kwaku),
        input: { projectId: team.id, toolId, content },
      })
    ).toMatchObject({
      status: "checked",
      toCorrect: [],
      changes: [],
      notTaken: [],
    })
  }
)
