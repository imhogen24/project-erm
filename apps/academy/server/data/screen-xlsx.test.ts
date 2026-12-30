import type { JsonObject, JsonValue } from "@imhogen/engine/db/schema"
import { fileReference } from "@imhogen/engine/fields/file-reference"
import { currentRecordId } from "@imhogen/engine/records/screen"
import type {
  Column,
  Field,
  ToolDefinition,
} from "@imhogen/engine/tools/define-tool"
import { getTool } from "@imhogen/engine/tools/registry"
import { eq } from "drizzle-orm"
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest"
import { z } from "zod"

import { projectClients, projectPhases, toolRecords } from "@/db/schema"
import type { ScreenData } from "@/lib/screen-data"
import { DESIGN_BRIEF, MASTER_BOM } from "@/lib/tool-id"
import { registeredTools } from "@/lib/tools"
import { sampleMasterBomSaved } from "@/samples/parts"
import { createReviewWorld, type Team } from "@/server/phases/testing"
import { NOW } from "@/server/projects/testing"

import { answersIn, fieldsOf, workedOutOf } from "./screen-fields"
import { screenSheets } from "./screen-sheets"
import { screenXlsxFile, xlsxOf } from "./screen-xlsx"
import { readXlsx } from "./xlsx-testing"

vi.setConfig({ testTimeout: 20_000 })

const FILE = "11111111-1111-4111-8111-111111111111"

// Another answer in every cell, so one that is lost or in the wrong place is missed.
function sampler() {
  let count = 0

  const next = () => (count += 1)

  return function sampleOf(each: Field | Column): JsonValue {
    switch (each.type) {
      case "number":
      case "currency":
      case "percentage": {
        return next() + 0.5
      }

      case "date": {
        return "2027-02-01"
      }

      case "boolean": {
        return true
      }

      case "fileLink": {
        return fileReference(FILE)
      }

      case "drawing": {
        return { scene: fileReference(FILE), image: fileReference(FILE) }
      }

      case "list": {
        return [1, 2].map(() =>
          Object.fromEntries(
            each.fields.map(({ key, type }) => [
              key,
              type === "drawing"
                ? { scene: fileReference(FILE), image: fileReference(FILE) }
                : `item ${next()}`,
            ])
          )
        )
      }

      case "table": {
        return [1, 2].map(() =>
          Object.fromEntries(
            each.columns.map((column) => [column.key, sampleOf(column)])
          )
        )
      }

      case "itemGrid": {
        const own = Object.fromEntries(
          [...each.before, ...each.after].flatMap(({ key, type }) =>
            type === "worked"
              ? []
              : [[key, type === "percentage" ? next() : `own ${next()}`]]
          )
        )

        const cells = Object.fromEntries(
          each.cells.flatMap(({ key, type }) =>
            type === "worked"
              ? []
              : [
                  [
                    key,
                    type === "pick"
                      ? { letter: "A", text: `pick ${next()}` }
                      : next(),
                  ],
                ]
          )
        )

        return {
          ...("added" in each.rows && { rows: ["1", "2"] }),
          own: { "1": own },
          cells: { C1: { "1": cells } },
        }
      }

      case "select": {
        // What approved work no longer has reads so on the screen too, never its code.
        return each.showsNames ? "Removed" : `=text ${next()}`
      }

      default: {
        return `=text ${next()}`
      }
    }
  }
}

const dataOf = (
  tool: ToolDefinition,
  values: JsonObject,
  live: JsonObject = {}
): ScreenData => {
  const fields = fieldsOf(tool)
  const payload = answersIn(values, fields)

  return {
    schema_version: 1,
    exported_at: "2027-01-12T14:05:00.000Z",
    project: { id: "IGA-2026-001", title: "Peeler", route: "AC-PD" },
    phase: {
      workbook: tool.workbook,
      title: "P1 Brief",
      state: "approved",
      version: 2,
      thesis_only: false,
    },
    tool_id: tool.id,
    tool_name: tool.name,
    fields,
    payload,
    worked_out: workedOutOf(tool, payload, live),
    files: [{ ref: fileReference(FILE), name: "photo.png", type: "image/png" }],
    sha256_hash: "0".repeat(64),
  }
}

const fileOf = async (
  tool: ToolDefinition,
  values: JsonObject,
  live?: JsonObject
) =>
  readXlsx(
    await xlsxOf(screenSheets(dataOf(tool, values, live), { tool, values }))
  )

// Every single answer in a value, as the file must show it.
const leavesOf = (value: JsonValue): string[] => {
  if (Array.isArray(value)) {
    return value.flatMap(leavesOf)
  }

  const parts = z.record(z.string(), z.json()).safeParse(value).data

  if (parts) {
    return Object.values(parts).flatMap(leavesOf)
  }

  return [value === true ? "Yes" : String(value)]
}

describe("every registered screen", () => {
  it.each(registeredTools.map(({ id }) => id))(
    "%s holds the answers of its data file",
    async (toolId) => {
      const tool = getTool(toolId)!
      const sampleOf = sampler()

      const values = Object.fromEntries(
        tool.fields.map((field) => [field.key, sampleOf(field)])
      )

      const { sheets } = await fileOf(tool, values)

      const inFile = sheets
        .flatMap(({ rows }) => rows.flat())
        .flatMap((cell) => (cell ? [String(cell.value)] : []))
        .join("\n")

      const { payload, fields } = dataOf(tool, values)

      for (const { key, type } of fields) {
        // The letter of a pick, the IDs of a grid's rows and the two files of a drawing
        // are shown in words. The rest is there as it is.
        const { own = {}, cells = {} } = z
          .record(z.string(), z.json())
          .catch({})
          .parse(payload[key])

        const held = type === "itemGrid" ? [own, cells] : payload[key]

        for (const leaf of held === undefined ? [] : leavesOf(held)) {
          const shown = leaf.startsWith("file:")
            ? "photo.png"
            : leaf === "2027-02-01"
              ? "46419"
              : leaf

          expect(inFile, `${key}: ${leaf}`).toContain(shown)
        }
      }

      expect(sheets[0]!.name).toBe("About")
      expect(sheets.some(({ xml }) => xml.includes("<f>"))).toBe(false)
    }
  )
})

const text = (key: string, label: string) => ({
  key,
  label,
  type: "text" as const,
  required: false,
})

const table = (
  key: string,
  label: string,
  columns: ReturnType<typeof text>[]
) => ({ key, label, type: "table" as const, required: false, columns })

const screenOf = (
  fields: (ReturnType<typeof text> | ReturnType<typeof table>)[]
): ToolDefinition => ({ ...getTool(DESIGN_BRIEF)!, fields })

describe("the sheets", () => {
  it("say what the file is about, with a version only for approved work", async () => {
    const tool = screenOf([text("aim", "Aim")])
    const { sheets } = await fileOf(tool, { aim: "Peel" })

    expect(sheets.map(({ name }) => name)).toEqual(["About", "Answers"])
    expect(sheets[0]!.rows.map(([label]) => label!.value)).toEqual([
      "Project",
      "Project ID",
      "Route",
      "Phase",
      "State",
      "Version",
      "Screen",
      "Exported at (UTC)",
    ])
    expect(sheets[1]!.rows.at(-1)!.map((cell) => cell?.value)).toEqual([
      "Aim",
      "Peel",
    ])

    const data = dataOf(tool, {})

    const open = screenSheets(
      {
        ...data,
        phase: {
          ...data.phase,
          state: "open",
          version: null,
          thesis_only: false,
        },
      },
      { tool, values: {} }
    )

    expect(open[0]!.rows.map(([label]) => label!.value)).not.toContain(
      "Version"
    )
  })

  it("keep every text a text, whatever it begins with", async () => {
    const texts = ["=1+1", "+1", "-1", "@SUM(A1)", "007"]

    const { sheets } = await fileOf(
      screenOf([table("notes", "Notes", [text("note", "Note")])]),
      { notes: texts.map((note) => ({ note })) }
    )

    // Without single fields there is no sheet Answers.
    expect(sheets.map(({ name }) => name)).toEqual(["About", "Notes"])

    const cells = sheets[1]!.rows.slice(1).map(([cell]) => cell)

    expect(cells.map((cell) => cell!.value)).toEqual(texts)
    expect(cells.every((cell) => cell!.isText)).toBe(true)
    expect(sheets[1]!.xml).not.toContain("<f>")
  })

  it("give two tables of one title two sheets, and a long text an end", async () => {
    const column = text("note", "Note")

    const { sheets } = await fileOf(
      screenOf([
        table("one", "Notes", [column]),
        table("two", "Notes", [column]),
      ]),
      { one: [{ note: "a".repeat(40_000) }], two: [{ note: "b" }] }
    )

    expect(sheets.map(({ name }) => name)).toEqual([
      "About",
      "Notes",
      "Notes (2)",
    ])
    expect(String(sheets[1]!.rows[1]![0]!.value)).toHaveLength(32_767)
  })

  it("hold a table's first row in view, with Excel's filter", async () => {
    const { sheets } = await fileOf(
      screenOf([
        table("notes", "Notes", [text("one", "One"), text("two", "Two")]),
      ]),
      { notes: [{ one: "a" }, { two: "b" }] }
    )

    expect(sheets[1]!.xml).toContain('<autoFilter ref="A1:B3"')
    expect(sheets[1]!.xml).toMatch(/<pane [^>]*ySplit="1"/)
    // An empty answer is an empty cell.
    expect(sheets[1]!.rows[1]![1]).toBeUndefined()
  })
})

describe("on a project", () => {
  const world = createReviewWorld()
  const { database, ctx } = world

  let team: Team

  beforeEach(async () => {
    team = await world.setUp()
  })

  afterAll(async () => {
    await database.pool.end()
  })

  const asked = async (toolId: string, actor: string) => ({
    ctx: ctx(actor),
    input: { recordId: (await currentRecordId(database, team.id, toolId))! },
    now: NOW,
  })

  it("the parts list has its masses and costs as numbers", async () => {
    await database
      .insert(projectPhases)
      .values({ projectId: team.id, workbook: "02E", openedAt: NOW })
      .onConflictDoNothing()

    const record = await world.save(team, team.kwaku, MASTER_BOM, {})

    await database
      .update(toolRecords)
      .set({ payload: sampleMasterBomSaved })
      .where(eq(toolRecords.id, record.id))

    const { fileName, content } = await screenXlsxFile(
      await asked(MASTER_BOM, team.kwaku)
    )

    expect(fileName).toMatch(/^P6\.1 Master BOM - .+\.xlsx$/)

    const { sheets, styles } = readXlsx(content)

    const answers = new Map(
      sheets
        .find(({ name }) => name === "Answers")!
        .rows.map(([label, answer]) => [label?.value, answer])
    )

    expect(answers.get("Total mass")).toMatchObject({
      value: 57.6,
      isText: false,
    })
    expect(answers.get("Total cost")).toMatchObject({
      value: 4125,
      isText: false,
    })

    const [heads, first, ...others] = sheets.find(
      ({ name }) => name === "Parts"
    )!.rows

    const at = (label: string) =>
      heads!.findIndex((cell) => cell?.value === label)

    expect(first![at("Total Mass (kg)")]).toMatchObject({ value: 13.8 })
    expect(first![at("Unit Mass (kg)")]).toMatchObject({ value: 13.8 })
    expect(others.map((row) => row[at("Total Mass (kg)")]?.value)).toContain(
      3.4
    )
    expect(others).toHaveLength(17)
    expect(styles).toContain("GHS")
    expect(styles.toUpperCase()).toContain("FCE5CD")
    expect(styles.toUpperCase()).toContain("D9EAD3")
  })

  it("nobody outside the project gets it, nor a client", async () => {
    await world.complete(team)

    const client = await world.addPerson("Client", "client@x.example")

    await database
      .insert(projectClients)
      .values({ projectId: team.id, personId: client })

    for (const actor of [team.yaw, client]) {
      await expect(
        screenXlsxFile(await asked(DESIGN_BRIEF, actor))
      ).rejects.toThrow("Page not found")
    }

    await expect(
      screenXlsxFile(await asked(DESIGN_BRIEF, team.lecturer))
    ).resolves.toBeDefined()
  })
})
