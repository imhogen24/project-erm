import type { JsonObject } from "@imhogen/engine/db/schema"
import { fileReference } from "@imhogen/engine/fields/file-reference"
import type { Storages } from "@imhogen/engine/files/storage"
import type { Section } from "@imhogen/engine/pdf/record-document"
import { renderRecord, type Content } from "@imhogen/engine/pdf/record-pdf"
import { currentRecordId } from "@imhogen/engine/records/screen"
import {
  missingFrom,
  readPdf,
  type PageOfPdf,
} from "@imhogen/engine/testing/read-pdf"
import { and, eq } from "drizzle-orm"
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest"

import {
  auditLog,
  files,
  personProjectRoles,
  projectPhases,
  supervisorRequests,
  toolRecords,
  type Role,
} from "@/db/schema"
import {
  CYCLE_PLAN,
  DESIGN_BRIEF,
  ENV_REG_REQS,
  FUNCTION_STRUCTURE,
  LIFE_PHASE_ANALYSIS,
  LIFE_PHASE_REQS,
  MASTER_SPEC,
  PLAN_AND_STRATEGY,
  SYSTEM_REQS,
  TRANSFORMATION,
} from "@/lib/tool-id"
import {
  BRIEF,
  createReviewWorld,
  withCell,
  type Team,
} from "@/server/phases/testing"
import { closeProject } from "@/server/projects/close-project"
import { NOW } from "@/server/projects/testing"

import { fonts } from "./fonts"
import { screenContent, screenPdf } from "./screen-pdf"

// Each test fills in a whole phase, which is slow while other files run too.
vi.setConfig({ testTimeout: 20_000 })

const world = createReviewWorld()

const { database, ctx } = world

const DOWNLOADED = new Date("2027-01-12T14:05:00Z")

const NOT_FOUND = "Page not found"

const at = (minutes: number) => new Date(NOW.getTime() + minutes * 60_000)

let team: Team

beforeEach(async () => {
  team = await world.setUp()
})

afterAll(async () => {
  await database.pool.end()
})

const recordOf = async (toolId: string) =>
  (await currentRecordId(database, team.id, toolId))!

type Asked = { actor?: string; version?: string; storage?: Storages }

async function asked(toolId: string, { actor, version, storage }: Asked = {}) {
  return {
    ctx: ctx(actor ?? team.kwaku),
    input: {
      recordId: await recordOf(toolId),
      ...(version !== undefined && { version }),
    },
    now: DOWNLOADED,
    storage,
  }
}

const contentOf = async (toolId: string, options?: Asked) =>
  screenContent(await asked(toolId, options))

const pagesOf = async (toolId: string, options?: Asked) =>
  readPdf((await screenPdf(await asked(toolId, options))).content)

const stateOf = async (options?: Asked) =>
  (await contentOf(DESIGN_BRIEF, options)).content.state

const textOf = (pages: PageOfPdf[]) => pages.map(({ text }) => text).join(" ")

const watermarkOf = ({ pieces }: PageOfPdf) =>
  pieces
    .filter(({ isTurned }) => isTurned)
    .map(({ text }) => text)
    .join(" ")

const rowsIn = (sections: Section[], title: string) => {
  const found = sections.find(
    (section) => section.kind === "table" && section.title === title
  )

  return found?.kind === "table" ? found.rows : []
}

const valueIn = (sections: Section[], label: string) =>
  sections
    .flatMap((section) => (section.kind === "rows" ? section.rows : []))
    .find((row) => row.label === label)?.value

const SPECS = "Master design specification"

// The first phase approved, changed, and approved again.
async function approved() {
  await world.submitted(team)
  await world.approve(team, team.lecturer, { now: at(1) })
}

async function reopened() {
  await world.ask(team, team.kwaku, { now: at(2) })
  await world.reopen(team, team.lecturer, at(3))
}

const brief = (primaryObjective: string): JsonObject => ({
  ...BRIEF,
  primaryObjective,
})

// Every string a section prints.
function wordsOf(section: Section): string[] {
  switch (section.kind) {
    case "rows": {
      return [
        section.title,
        ...section.rows.flatMap(({ label, value }) => [label, value]),
      ]
    }

    case "table": {
      return [
        section.title,
        ...section.columns,
        ...section.rows.flat(),
        ...(section.total ?? []),
      ]
    }

    case "drawing": {
      return [section.title]
    }

    default: {
      throw new Error(`No ${section.kind} section is expected here`)
    }
  }
}

const packed = (text: string) => text.replaceAll(/\s+/g, "")

// No text leaves the margins, and none runs into the text beside it.
function expectTidy(pages: PageOfPdf[]) {
  for (const { width, height, pieces } of pages) {
    const straight = pieces.filter(({ isTurned }) => !isTurned)

    for (const piece of straight) {
      expect(piece.left, piece.text).toBeGreaterThanOrEqual(39)
      expect(piece.left + piece.width, piece.text).toBeLessThanOrEqual(
        width - 39
      )
      expect(piece.foot, piece.text).toBeGreaterThan(20)
      expect(piece.foot, piece.text).toBeLessThan(height - 39)

      const beside = straight.filter(
        (other) =>
          Math.abs(other.foot - piece.foot) < 1 && other.left > piece.left + 0.5
      )

      for (const other of beside) {
        expect(
          piece.left + piece.width,
          `"${piece.text}" runs into "${other.text}"`
        ).toBeLessThanOrEqual(other.left + 0.5)
      }
    }
  }
}

describe("what a screen's PDF says", () => {
  it("is named and headed after the screen, the project and its phase", async () => {
    await world.complete(team)

    const { fileName, content } = await contentOf(MASTER_SPEC)

    expect(fileName).toBe("P1.6 Master Design Spec - Peeler.pdf")
    expect(content.title).toBe("P1.6 Master Design Spec")
    expect(content.line).toMatch(
      /^Peeler · IGA-20\d\d-\d{3} · P1 Brief and specifications$/
    )
    expect(content.state).toBe("Draft")
    expect(content.facts.map(({ label }) => label)).toEqual([
      "Project ID",
      "Prepared by",
      "Checked by",
      "Date checked",
      "Date approved",
      "Started",
      "Completed",
      "Iteration",
    ])
    expect(content.facts[0]!.value).toMatch(/^IGA-/)
  })

  it.each([
    [DESIGN_BRIEF, false],
    [LIFE_PHASE_ANALYSIS, true],
    [LIFE_PHASE_REQS, false],
    [SYSTEM_REQS, false],
    [ENV_REG_REQS, false],
    [MASTER_SPEC, true],
    [PLAN_AND_STRATEGY, false],
    [CYCLE_PLAN, true],
  ])(
    "prints all of %s, tidy, and on its side: %s",
    async (toolId, onItsSide) => {
      await world.complete(team)

      const { content, look } = await contentOf(toolId)
      const pages = await readPdf(await renderRecord(content, look))
      const text = packed(textOf(pages))

      for (const words of content.sections.flatMap(wordsOf)) {
        expect(text).toContain(packed(words))
      }

      expectTidy(pages)

      for (const [index, page] of pages.entries()) {
        expect(page.width > page.height).toBe(onItsSide)
        expect(page.text).toContain(
          `${content.title} · Downloaded 12 Jan 2027, 14:05 · Page ${index + 1} of ${pages.length}`
        )
        expect(watermarkOf(page)).toBe("IMHOGEN ACADEMY FREE")
      }
    }
  )

  it("holds the worked-out cells, the totals and the words behind picked IDs", async () => {
    await world.complete(team)

    const { sections } = (await contentOf(MASTER_SPEC)).content
    const [first] = rowsIn(sections, SPECS)
    const said = JSON.stringify(sections)

    expect(first![0]).toBe("DS-001")
    expect(first![6]).toBe("-")
    expect(first![10]).toMatch(/^LP-001: /)
    expect(first![11]).toBe("Complete")
    expect(rowsIn(sections, SPECS)).toHaveLength(21)
    expect(valueIn(sections, "Specifications")).toBe("21")
    expect(valueIn(sections, "Open conflicts")).toBe("0")
    expect(
      rowsIn(sections, "Requirement conflict & trade-off log")[0]![1]
    ).toMatch(/^DS-009: /)
    expect(said).not.toContain("Last number given")

    const analysis = (await contentOf(LIFE_PHASE_ANALYSIS)).content.sections

    expect(rowsIn(analysis, "All 10 lifecycle phases")[0]!.at(-1)).toBe("Yes")

    const plan = (await contentOf(CYCLE_PLAN)).content.sections

    expect(valueIn(plan, "Total weeks")).toBe("16")
  })

  it("shows every fixed row of a table nobody filled in", async () => {
    await world.save(team, team.kwaku, DESIGN_BRIEF, {
      primaryObjective: "Peel.",
    })

    const { sections } = (await contentOf(DESIGN_BRIEF)).content

    const boundary = rowsIn(
      sections,
      "System boundary, I/O operands & constraints"
    )

    expect(boundary).toHaveLength(4)
    expect(boundary[0]).toEqual([
      "Material Input/Output",
      "—",
      "—",
      "Material (M)",
      "—",
      "Open",
    ])
  })

  it("has every worked-out cell of a row, whoever works it out", async () => {
    await approved()
    await world.fillConcepts(team)

    const { sections } = (await contentOf(FUNCTION_STRUCTURE)).content
    const evoked = rowsIn(sections, "Evoked functions")

    expect(evoked).toHaveLength(6)

    // Verb + Noun, then Status.
    for (const row of evoked) {
      expect(row.slice(-2)).toEqual(["OK", "Mapped"])
    }

    expect(rowsIn(sections, "Main & assisting functions")[0]).toContain("OK")
  })

  it("takes a value from another screen, and names an uploaded file", async () => {
    await approved()
    await world.save(team, team.kwaku, TRANSFORMATION, {
      stages: [{ name: "Peel" }],
    })

    const concept = (await contentOf(TRANSFORMATION)).content

    expect(valueIn(concept.sections, "Primary Objective")).toBe(
      BRIEF.primaryObjective
    )

    const [file] = await database
      .insert(files)
      .values({
        key: "secret-storage-key",
        name: "weigh test.png",
        contentType: "image/png",
        storage: "uploadthing",
        size: 2048,
        uploadedBy: team.kwaku,
        projectId: team.id,
      })
      .returning()

    await world.openParts(team, {
      parts: [
        {
          partNumber: "COTS-BLT-1",
          name: "Belt",
          subAssembly: "Drive Assy",
          level: "L2",
          quantity: 3,
          makeBuy: "Buy",
          material: "Rubber",
          unitMass: 0.1,
          unitCost: 450,
          document: fileReference(file!.id),
        },
      ],
    })

    const text = textOf(await pagesOf("02E-P6.1"))

    expect(text).toContain("weigh test.png")
    expect(text).toContain("1,350.00")
    expect(text).not.toContain("secret-storage-key")
  })

  it("has a drawing's picture, and says so when it cannot be read", async () => {
    const [picture] = await database
      .insert(files)
      .values({
        key: "system-boundary.png",
        name: "drawing.png",
        contentType: "image/png",
        storage: "seed",
        size: 2048,
        uploadedBy: team.kwaku,
        projectId: team.id,
      })
      .returning()

    const reference = fileReference(picture!.id)

    await world.save(team, team.kwaku, DESIGN_BRIEF, {
      ...BRIEF,
      contextDiagram: { scene: reference, image: reference },
    })

    const readable = await pagesOf(DESIGN_BRIEF)

    expect(readable.reduce((sum, { pictures }) => sum + pictures, 0)).toBe(1)
    expect(textOf(readable)).not.toContain("could not be read")

    const refuse = async (): Promise<never> => {
      throw new Error("The storage does not answer")
    }

    const broken = {
      signedLink: refuse,
      read: refuse,
      write: refuse,
      remove: refuse,
    }

    const silent = vi.spyOn(console, "error").mockImplementation(() => {})

    const unread = await pagesOf(DESIGN_BRIEF, {
      storage: { uploadthing: broken, seed: broken },
    })

    silent.mockRestore()

    expect(textOf(unread)).toContain("This drawing could not be read.")
  })

  it("leaves out what is about the work: why it was sent back", async () => {
    await world.submitted(team)
    await world.sendBack(team, team.lecturer, "Compare a second motor.")

    const text = textOf(await pagesOf(DESIGN_BRIEF))

    expect(text).not.toContain("Compare a second motor")
  })
})

describe("the watermark", () => {
  it("is of the project's workspace, whoever downloads and whatever the state", async () => {
    await world.submitted(team)

    const markFor = async (actor: string) =>
      (await contentOf(DESIGN_BRIEF, { actor })).look.watermark

    const pro = await world.addWorkspace(team.esi, "Pro")

    await world.setWorkspace(pro, { plan: "capstone_pro" })

    // Esi has a Pro workspace of her own. The supervisor has no plan.
    expect(await markFor(team.esi)).toBe("IMHOGEN ACADEMY FREE")

    await world.approve(team, team.lecturer, { now: at(1) })

    expect(await markFor(team.lecturer)).toBe("IMHOGEN ACADEMY FREE")

    await world.setWorkspace(team.workspace, { plan: "capstone_pro" })

    expect(await markFor(team.lecturer)).toBeUndefined()
    expect(
      (await pagesOf(DESIGN_BRIEF)).map((page) => watermarkOf(page)).join("")
    ).toBe("")
  })
})

describe("the state line", () => {
  it("follows the phase through its review and a change", async () => {
    await world.complete(team)
    expect(await stateOf()).toBe("Draft")

    await world.signAll(team)
    await world.submit(team, team.kwaku)
    expect(await stateOf()).toBe("In review")

    await world.sendBack(team, team.lecturer)
    expect(await stateOf()).toBe("Draft")

    await world.signAll(team)
    await world.submit(team, team.kwaku)
    await world.approve(team, team.lecturer, { now: at(1) })
    expect(await stateOf()).toBe("Approved, version 1")

    await reopened()
    expect(await stateOf()).toBe("Draft")
    expect(await stateOf({ version: "1" })).toBe(
      "Version 1, approved 10 Dec 2026"
    )

    await world.submitAgain(team, at(4))
    await world.approve(team, team.lecturer, { now: at(5) })
    expect(await stateOf()).toBe("Approved, version 2")
  })
})

describe("an earlier version", () => {
  it("stays as it was, whatever changes on any screen, in a limit or in the names", async () => {
    await approved()
    await reopened()

    const before = await contentOf(MASTER_SPEC, { version: "1" })
    const wasBrief = await contentOf(DESIGN_BRIEF, { version: "1" })

    expect(before.fileName).toBe(
      "P1.6 Master Design Spec - Peeler - version 1.pdf"
    )

    await world.edit(team, team.kwaku, LIFE_PHASE_REQS, (payload) =>
      withCell(payload, "requirements", 0, { statement: "Peel 999 kg/hr." })
    )
    await world.save(
      team,
      team.kwaku,
      DESIGN_BRIEF,
      brief("Deliver >=180 kg/hr.")
    )
    await world.setLimit(team, "budget_cap", "5000")

    // The change is in today's, in the words behind the picked ID.
    expect(
      rowsIn((await contentOf(MASTER_SPEC)).content.sections, SPECS)[0]![10]
    ).toBe("LP-001: Peel 999 kg/hr.")

    await world.submitAgain(team, at(6))
    await world.approve(team, team.lecturer, { now: at(7) })

    expect(await contentOf(MASTER_SPEC, { version: "1" })).toEqual(before)
    expect(await contentOf(DESIGN_BRIEF, { version: "1" })).toEqual(wasBrief)
    expect(
      valueIn(
        (await contentOf(DESIGN_BRIEF)).content.sections,
        "Primary Objective"
      )
    ).toBe("Deliver >=180 kg/hr.")
  })
})

describe("who gets it", () => {
  async function addPersonAs(role: Role, projectId = team.id) {
    const personId = await world.addPerson(
      role,
      `${role}@x.example`.toLowerCase()
    )

    await database
      .insert(personProjectRoles)
      .values({ personId, projectId, role })

    return personId
  }

  const answerTo = async (actor: string) =>
    contentOf(DESIGN_BRIEF, { actor }).then(
      ({ content }) => content.title,
      (error: Error) => error.message
    )

  it("everyone on the project, also a supervisor not confirmed and once it is closed", async () => {
    await world.complete(team)

    const everyone = [
      team.kwaku,
      team.esi,
      team.lecturer,
      await addPersonAs("Observer"),
      await addPersonAs("Mentor"),
    ]

    await database
      .update(supervisorRequests)
      .set({ status: "refused", reason: "Not a lecturer" })
      .where(eq(supervisorRequests.projectId, team.id))

    for (const actor of everyone) {
      expect(await answerTo(actor)).toBe("P1.1 Design Brief")
    }

    await closeProject({
      ctx: ctx(team.kwaku),
      input: { projectId: team.id, reason: "The team stopped." },
      now: at(1),
    })

    for (const actor of everyone) {
      expect(await answerTo(actor)).toBe("P1.1 Design Brief")
    }
  })

  it("nobody else, IMHOGEN's staff and a person on another project included", async () => {
    await world.complete(team)

    const other = await world.start(
      team.yaw,
      await world.addWorkspace(team.yaw, "Other")
    )

    expect(await answerTo(team.yaw)).toBe(NOT_FOUND)
    expect(await answerTo(await addPersonAs("Mentor", other))).toBe(NOT_FOUND)
    expect(await answerTo(team.ama)).toBe(NOT_FOUND)
    expect(await answerTo(team.akua)).toBe(NOT_FOUND)
  })
})

describe("what is not there", () => {
  const refusalOf = (recordId: string, version?: string) =>
    screenContent({
      ctx: ctx(team.kwaku),
      input: { recordId, ...(version !== undefined && { version }) },
    }).then(
      () => "It was not refused",
      (error: Error) => error.message
    )

  it("a record that does not exist, or whose ID is none", async () => {
    expect(await refusalOf(crypto.randomUUID())).toBe(NOT_FOUND)
    expect(await refusalOf("1")).toBe(NOT_FOUND)
  })

  it("a void record", async () => {
    await world.complete(team)

    const recordId = await recordOf(DESIGN_BRIEF)

    await database
      .update(toolRecords)
      .set({ state: "void" })
      .where(eq(toolRecords.id, recordId))

    expect(await refusalOf(recordId)).toBe(NOT_FOUND)
  })

  it("a draft of a phase that is not open, as an earlier route may leave", async () => {
    await approved()
    await world.save(team, team.kwaku, TRANSFORMATION, {
      stages: [{ name: "Peel" }],
    })

    const recordId = await recordOf(TRANSFORMATION)

    expect(await refusalOf(recordId)).toBe("It was not refused")

    await database
      .delete(projectPhases)
      .where(
        and(
          eq(projectPhases.projectId, team.id),
          eq(projectPhases.workbook, "02B")
        )
      )

    expect(await refusalOf(recordId)).toBe(NOT_FOUND)
  })

  it("a version that is not under Earlier versions, or is no whole number", async () => {
    await approved()

    const recordId = await recordOf(DESIGN_BRIEF)

    expect(await refusalOf(recordId, "1")).toBe(NOT_FOUND)

    await reopened()

    expect(await refusalOf(recordId, "1")).toBe("It was not refused")

    for (const version of ["2", "0", "", "1.0", "01", "-1", "one", "1,1"]) {
      expect(await refusalOf(recordId, version), version).toBe(NOT_FOUND)
    }
  })
})

it("changes nothing and writes no log line", async () => {
  await world.complete(team)

  const everything = async () => ({
    records: await world.records(team),
    log: (await database.select().from(auditLog)).length,
    access: await world.accessLines(team.id),
  })

  const before = await everything()

  await pagesOf(DESIGN_BRIEF)

  expect(await everything()).toEqual(before)
})

describe("the page in Academy's font", () => {
  const SIGNS = "≥ ≤ Δ Ω σ → ɛ ɔ ₵ × ° ± ² ³ µ"

  const content = (...sections: Section[]): Content => ({
    title: "P9.9 Test",
    subject: "Test",
    line: "Test",
    facts: [],
    sections,
  })

  it("has the signs engineers in Ghana type, in regular and in bold", async () => {
    const [page] = await readPdf(
      await renderRecord(
        // A heading is in bold, a text is not.
        content({ kind: "text", title: SIGNS, text: `So ${SIGNS}` }),
        { fonts }
      )
    )

    expect(page!.text).toContain(`${SIGNS} So ${SIGNS}`)
    expect(missingFrom(fonts.regular, SIGNS)).toEqual([])
    expect(missingFrom(fonts.bold, SIGNS)).toEqual([])
    expect(missingFrom(fonts.regular, "漢")).toEqual(["漢"])
  })

  it("can be searched for a word with fi, fl or ff in it", async () => {
    const [page] = await readPdf(
      await renderRecord(
        content({ kind: "text", title: "Specification", text: "flesh offset" }),
        { fonts }
      )
    )

    expect(page!.text).toContain("Specification flesh offset")
  })

  it("holds 2,000 characters in a narrow column, also with no space in them", async () => {
    const words = Array.from({ length: 400 }, (_, index) =>
      String(index).padStart(4, "x")
    ).join(" ")

    const unbroken = "abcdefghij".repeat(200)

    const pages = await readPdf(
      await renderRecord(
        content({
          kind: "table",
          title: "Narrow",
          columns: Array.from({ length: 12 }, (_, index) => `Column ${index}`),
          rows: [words, unbroken].map((long) => [
            long,
            ...Array.from({ length: 11 }, () => "short"),
          ]),
        }),
        { fonts, landscape: true }
      )
    )

    expectTidy(pages)

    const firstColumn = pages
      .flatMap(({ pieces }) => pieces)
      .filter(({ left }) => left < 50)
      .map(({ text }) => text)
      .join("")

    expect(packed(firstColumn)).toContain(packed(words))
    expect(packed(firstColumn)).toContain(unbroken)
  })

  it("never leaves a heading alone at the foot of a page", async () => {
    // One more line each time, so some heading falls on every place of a page.
    for (let lines = 36; lines < 52; lines += 1) {
      const pages = await readPdf(
        await renderRecord(
          content(
            {
              kind: "text",
              title: "First",
              text: Array.from({ length: lines }, () => "a line").join("\n"),
            },
            {
              kind: "table",
              title: "Second",
              columns: ["Head"],
              rows: [["body"]],
            }
          ),
          { fonts }
        )
      )

      const page = pages.find(({ text }) => text.includes("Second"))

      expect(page!.text, `${lines} lines`).toContain("Second Head body")
    }
  })
})
