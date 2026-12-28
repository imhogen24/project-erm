import type { JsonObject } from "@imhogen/engine/db/schema"
import type { FileStorage, Storages } from "@imhogen/engine/files/storage"
import type { Block } from "@imhogen/engine/pdf/document-pdf"
import { readPdf } from "@imhogen/engine/testing/read-pdf"
import {
  A3_LANDSCAPE,
  lockedPdf,
  samplePdf,
} from "@imhogen/engine/testing/sample-files"
import { defineTool } from "@imhogen/engine/tools/define-tool"
import { registerTool } from "@imhogen/engine/tools/registry"
import { and, eq } from "drizzle-orm"
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest"

import type { PhaseState } from "@/db/project-lists"
import {
  files,
  personProjectRoles,
  phaseSubmissions,
  projectDetails,
  projectPhases,
  projects,
  toolRecords,
  type Role,
} from "@/db/schema"
import type { Workbook } from "@/db/workbook-list"
import { TEXT_LENGTH } from "@/lib/chapter-problems"
import { BELIEVE_AND_PUGH, DESIGN_BRIEF, MASTER_SPEC } from "@/lib/tool-id"
import { refused, withCell, type Team } from "@/server/phases/testing"
import { at, createMarkWorld } from "@/server/phases/testing-marks"
import { submitThesis } from "@/server/phases/testing-thesis"
import { closeProject } from "@/server/projects/close-project"
import { NOW } from "@/server/projects/testing"

import { screenContent } from "./screen-pdf"
import { LARGEST_FILE, thesisContent, thesisPdf } from "./thesis-pdf"

// Each test takes a project through several approvals.
vi.setConfig({ testTimeout: 60_000, hookTimeout: 60_000 })

// A screen of the third phase that holds files, which none of its own does.
registerTool(
  defineTool({
    id: "X5",
    name: "CAD files",
    workbook: "02C",
    tier: "both",
    fields: ["one", "two", "three", "four"].map((key) => ({
      key,
      label: key,
      type: "fileLink" as const,
    })),
  })
)

const PUGH = `${BELIEVE_AND_PUGH}:pugh`

const SPEC = `${MASTER_SPEC}:specifications`

const DIAGRAM = `${DESIGN_BRIEF}:contextDiagram`

const NOT_FOUND = "Page not found"

const DOWNLOADED = new Date("2027-01-12T14:05:00Z")

const world = createMarkWorld()

const { database, ctx } = world

let team: Team

const putPhase = (workbook: Workbook, state: PhaseState) =>
  database
    .insert(projectPhases)
    .values({
      projectId: team.id,
      workbook,
      state,
      openedAt: NOW,
      approvedAt: NOW,
    })
    .onConflictDoUpdate({
      target: [projectPhases.projectId, projectPhases.workbook],
      set: { state, approvedAt: NOW },
    })

const EARLIER = ["02C", "02D", "02E", "02F"] as const

const thesisOpen = world.once(async () => {
  team = await world.begin()
  await world.secondPhase("approved")

  for (const workbook of EARLIER) {
    await putPhase(workbook, "approved")
  }

  await putPhase("02G", "open")

  return team
})

beforeEach(async () => {
  team = await thesisOpen()
})

afterAll(async () => {
  await database.pool.end()
})

type Asked = { actor?: string; chapter?: string; storage?: Storages }

const asked = ({ actor = team.kwaku, chapter, storage }: Asked = {}) => ({
  ctx: ctx(actor),
  input: { projectId: team.id, chapter },
  now: DOWNLOADED,
  storage,
})

const contentOf = (options?: Asked) => thesisContent(asked(options))

const pagesOf = async (options?: Asked) =>
  readPdf((await thesisPdf(asked(options))).content)

const write = (id: string, ...sections: JsonObject[]) =>
  world.save(`02G-${id}`, { sections })

const section = (heading: string, more: JsonObject = {}) => ({
  heading,
  text: "It works.",
  ...more,
})

const factsOf = async () =>
  Object.fromEntries(
    (await contentOf()).content.titleSheet!.facts.map(({ label, lines }) => [
      label,
      lines,
    ])
  )

const captionsIn = (blocks: Block[]) =>
  blocks.flatMap((block) =>
    block.kind === "table" || block.kind === "figure"
      ? [[block.kind, block.caption]]
      : []
  )

async function blocksOf(chapter: string) {
  const { content } = await contentOf({ chapter })

  return content.parts[0]!.blocks
}

async function addFile(name: string, key = name, size = 10) {
  const [file] = await database
    .insert(files)
    .values({
      storage: name.endsWith(".png") ? "seed" : "uploadthing",
      key:
        name.endsWith(".png") && key === name ? "system-boundary--x1.png" : key,
      name,
      size,
      contentType: name.endsWith(".png") ? "image/png" : "application/pdf",
      uploadedBy: team.kwaku,
      projectId: team.id,
    })
    .returning({ id: files.id })

  return file!.id
}

// The uploaded files by their key. Asked for any other, the test fails.
function storageOf(kept: Record<string, Buffer>) {
  const asks: string[] = []
  const nothing = () => Promise.reject(new Error("Only read"))

  const uploadthing: FileStorage = {
    read: (key) => {
      asks.push(key)

      return kept[key]
        ? Promise.resolve(kept[key])
        : Promise.reject(new Error("No such file"))
    },
    signedLink: nothing,
    write: nothing,
    remove: nothing,
  }

  return { storage: { uploadthing }, asks }
}

// Held by the third phase's approved screen, or only by a draft.
const holdFiles = (ids: string[], state: "locked" | "draft" = "locked") =>
  database.insert(toolRecords).values({
    projectId: team.id,
    toolId: "X5",
    state,
    payload: Object.fromEntries(
      ids.map((id, index) => [
        ["one", "two", "three", "four"][index]!,
        `file:${id}`,
      ])
    ),
  })

const attach = (ids: string[]) =>
  world.save("02G-CH-10", {
    sections: [section("Drawings")],
    attachments: ids.map((id) => `X5:${id}`).join(", "),
  })

describe("the title sheet", () => {
  it("names the project, its leader first, each student with their roles and the supervisor", async () => {
    await database.insert(personProjectRoles).values([
      { projectId: team.id, personId: team.kwaku, role: "TE" },
      { projectId: team.id, personId: team.abena, role: "CA" },
    ])

    const { content, fileName } = await contentOf()

    expect(content.titleSheet!.facts).toEqual([
      { label: "Kind of project", lines: ["Final-Year Capstone"] },
      { label: "Where", lines: ["Mechanical, KNUST"] },
      { label: "Project ID", lines: [expect.stringMatching(/^IGA-\d+-\d+$/)] },
      { label: "Project leader", lines: ["Kwaku Boateng"] },
      {
        label: "Team",
        lines: [
          "Abena Darkoa, Analysis & Simulation Engineer, CAD & Drafting Specialist",
          "Esi Mansah, Design Lead",
        ],
      },
      {
        label: "Supervisor",
        lines: ["Dr. K. Mensah-Bonsu, Senior Lecturer (Course PM)"],
      },
    ])
    expect(fileName).toBe(`Thesis - ${content.title}.pdf`)
    expect(content.foot).toBe(
      `${content.title} · Downloaded 12 Jan 2027, 14:05 UTC`
    )
  })

  it("has no Team for a leader alone, and says where the others are from", async () => {
    await database
      .delete(personProjectRoles)
      .where(
        and(
          eq(personProjectRoles.projectId, team.id),
          eq(personProjectRoles.role, "DE")
        )
      )
    await database
      .delete(personProjectRoles)
      .where(
        and(
          eq(personProjectRoles.projectId, team.id),
          eq(personProjectRoles.role, "AN")
        )
      )
    expect(await factsOf()).not.toHaveProperty("Team")

    const where = (set: Partial<typeof projectDetails.$inferInsert>) =>
      database
        .update(projectDetails)
        .set(set)
        .where(eq(projectDetails.projectId, team.id))

    await where({ teamKind: "student_association", groupId: team.association })
    expect((await factsOf()).Where).toEqual(["MechEng Student Assoc."])
    await where({ teamKind: "independent", groupId: null, groupName: null })
    expect((await factsOf()).Where).toEqual(["Independent team"])
  })

  it("has the canvas of CH-01, which has a page only with sections", async () => {
    const picture = `file:${await addFile("cover.png")}`

    await world.save("02G-CH-01", {
      cover: { scene: picture, image: picture },
    })

    const { content } = await contentOf()

    expect(content.titleSheet!.pictures![0].png).toBeInstanceOf(Buffer)
    expect(content.parts[0]!.heading).toBe("Abstract")

    await world.save("02G-CH-01", { sections: [section("Thanks")] })

    const now = (await contentOf()).content

    expect(now.titleSheet!.pictures).toBeUndefined()
    expect(now.parts.slice(0, 2).map(({ heading }) => heading)).toEqual([
      "Title Sheet & Sign-Off",
      "Abstract",
    ])
  })
})

describe("the pictures of the title sheet", () => {
  const saved = async (...fields: ("cover" | "secondPicture")[]) => {
    const drawn: JsonObject = {}

    for (const field of fields) {
      const picture = `file:${await addFile(`${field}.png`, `system-boundary--${field.toLowerCase()}.png`)}`

      drawn[field] = { scene: picture, image: picture }
    }

    await world.save("02G-CH-01", drawn)

    const { titleSheet } = (await contentOf({ chapter: "CH-01" })).content

    return (titleSheet!.pictures ?? []).flatMap((picture) =>
      picture
        ? [{ hasBytes: picture.png !== undefined, under: picture.under }]
        : []
    )
  }

  it("are the product and the prototype, each with its line, once both are there", async () => {
    expect(await saved("cover", "secondPicture")).toEqual([
      { hasBytes: true, under: "Product" },
      { hasBytes: true, under: "Prototype as built" },
    ])
  })

  it.each(["cover", "secondPicture"] as const)(
    "are the %s alone, with no line",
    async (field) => {
      expect(await saved(field)).toEqual([{ hasBytes: true, under: undefined }])
    }
  )

  it("are none without either", async () => {
    expect(await saved()).toEqual([])
  })
})

describe("the state line", () => {
  const stateNow = async () => (await contentOf()).content.titleSheet!.state

  it("says Draft or In review with today, and who approved it and when", async () => {
    expect(await stateNow()).toBe("Draft, 12 Jan 2027")

    await putPhase("02G", "in_review")
    await database.insert(phaseSubmissions).values({
      projectId: team.id,
      workbook: "02G",
      submittedBy: team.kwaku,
      submittedAt: NOW,
      checkResults: [],
      limitValues: {},
    })
    expect(await stateNow()).toBe("In review, 12 Jan 2027")

    const decide = (decision: "sent_back" | "approved") =>
      database
        .update(phaseSubmissions)
        .set({
          decision,
          comment: decision === "sent_back" ? "Again." : null,
          decidedBy: team.lecturer,
          decidedAt: new Date("2027-04-24T10:00:00Z"),
        })
        .where(
          and(
            eq(phaseSubmissions.projectId, team.id),
            eq(phaseSubmissions.workbook, "02G")
          )
        )

    await decide("sent_back")
    await putPhase("02G", "open")
    expect(await stateNow()).toBe("Draft, 12 Jan 2027")

    await decide("approved")
    await putPhase("02G", "approved")
    // Another supervisor came later.
    await database
      .update(personProjectRoles)
      .set({ personId: team.akua })
      .where(
        and(
          eq(personProjectRoles.projectId, team.id),
          eq(personProjectRoles.role, "SUP")
        )
      )
    expect(await stateNow()).toBe(
      "Approved by Dr. K. Mensah-Bonsu, 24 Apr 2027"
    )
  })
})

describe("the chapters", () => {
  it("number their headings, tables and figures, and trace each part", async () => {
    const image = `file:${await addFile("rig.png")}`
    const picture = { scene: image, image }

    await database
      .update(toolRecords)
      .set({ payload: { contextDiagram: picture } })
      .where(
        and(
          eq(toolRecords.projectId, team.id),
          eq(toolRecords.toolId, DESIGN_BRIEF)
        )
      )

    await write(
      "CH-03",
      section("Needs", { approved: `${SPEC}, ${DIAGRAM}` }),
      section("Rig", { picture, caption: "Test rig in the workshop" })
    )
    await write("CH-04", section("Choice", { approved: PUGH }))
    await write("CH-10", section("More", { approved: `${SPEC}, ${PUGH}` }))
    await write("CH-02", section("Short", { approved: SPEC }))

    const { parts } = (await contentOf()).content

    expect(parts.map(({ heading }) => heading).slice(0, 4)).toEqual([
      "Abstract",
      "1 Purpose & Master Design Spec",
      "2 Concept Synthesis & Selection",
      "3 Embodiment & Math Models",
    ])
    expect(parts[1]!.blocks).toMatchObject([
      { kind: "heading", text: "1.1 Needs" },
      { kind: "text", text: "It works." },
      { landscape: true },
      { kind: "figure" },
      { kind: "heading", text: "1.2 Rig" },
      { kind: "text" },
      { kind: "figure" },
    ])
    expect(captionsIn(parts[1]!.blocks)).toEqual([
      [
        "table",
        "Table 1.1 Master design specification (P1.6, approved version 1)",
      ],
      [
        "figure",
        "Figure 1.1 System boundary & context diagram (P1.1, approved version 1)",
      ],
      ["figure", "Figure 1.2 Test rig in the workshop"],
    ])
    expect(captionsIn(parts[2]!.blocks)).toEqual([
      ["table", "Table 2.1 Weighted Pugh matrix (P4.3, approved version 1)"],
    ])
    // The same alone as in the thesis.
    expect(await blocksOf("CH-04")).toEqual(parts[2]!.blocks)
    // The parts of its own chapter may be of any phase.
    expect(captionsIn(parts.at(-1)!.blocks)).toEqual([
      [
        "table",
        "Table A.1 Master design specification (P1.6, approved version 1)",
      ],
      ["table", "Table A.2 Weighted Pugh matrix (P4.3, approved version 1)"],
    ])
    expect(captionsIn(parts[0]!.blocks)).toEqual([
      ["table", "Master design specification (P1.6, approved version 1)"],
    ])
    expect(parts.at(-1)!.heading).toBe("Appendix: Drawings, Calcs & Refs")
  })

  it("say what is not written, what is no longer approved, and leave blank sections out", async () => {
    await write("CH-03", {}, { heading: "Only this" })
    await write("CH-04", section("Choice", { approved: "02B-P4.3:gone" }))

    expect(await blocksOf("CH-03")).toMatchObject([
      { kind: "heading", text: "1.1 Only this" },
      { kind: "text", text: "" },
    ])
    expect(await blocksOf("CH-04")).toContainEqual({
      kind: "text",
      text: "This part is no longer approved work.",
    })
    expect(await blocksOf("CH-05")).toEqual([
      { kind: "text", text: "Not written yet." },
    ])
  })

  it("list the standards by code and name, then the other sources", async () => {
    await world.save("02G-CH-10", {
      sections: [section("More")],
      standards: "iso-12100",
      sources: [{ source: "Ofori, Y. (2026). Peeling." }],
    })

    expect((await blocksOf("CH-10")).slice(-2)).toEqual([
      { kind: "heading", text: "References" },
      {
        kind: "numbered",
        items: [
          "ISO 12100: Safety of machinery: risk assessment and risk reduction",
          "Ofori, Y. (2026). Peeling.",
        ],
      },
    ])
  })

  it("print the kept version while its phase is open for a change, never a draft", async () => {
    await write("CH-03", section("Needs", { approved: SPEC }))

    const before = await blocksOf("CH-03")

    await world.ask(team, team.kwaku, { now: at(20) })
    await world.reopen(team, team.lecturer, at(21))
    await world.edit(team, team.kwaku, MASTER_SPEC, (payload) =>
      withCell(payload, "specifications", 0, { parameter: "A DRAFT ONLY" })
    )

    expect(await blocksOf("CH-03")).toEqual(before)
  })
})

describe("the whole file", () => {
  it("has every sign, a long text and title, a team of eight, and the real pages in its contents", async () => {
    const signs = "≥ ≤ Δ Ω σ → ɛ ɔ ₵ × ° ± ² ³ µ"
    const title = "Peeler with a very long name ".repeat(5).trim()

    const long = Array.from({ length: 4000 }, (_, index) => `w${index}`)
      .join(" ")
      .slice(0, TEXT_LENGTH)

    await database
      .update(projects)
      .set({ name: title })
      .where(eq(projects.id, team.id))

    for (const name of ["Ada", "Ben", "Cee", "Dan", "Eve"]) {
      await database.insert(personProjectRoles).values({
        projectId: team.id,
        personId: await world.addPerson(
          `${name} Mensah`,
          `${name}@university.example`,
          "student"
        ),
        role: "TE",
      })
    }

    await write("CH-02", section("Signs", { text: signs }))
    await write("CH-03", section("Needs", { text: long, approved: SPEC }))
    await write("CH-04", section("Choice", { approved: PUGH }))

    const pages = await pagesOf()
    const all = pages.map(({ text }) => text).join(" ")

    expect(pages[0]!.text).toContain("Eve Mensah, Prototype & Test Engineer")
    expect(all).toContain(signs)
    expect(new Set(all.match(/\bw\d+\b/g)).size).toBeGreaterThan(3000)
    expect(all).toContain("DS-021")

    for (const [index, { width, pieces, text }] of pages.entries()) {
      expect(pieces.some(({ isTurned }) => isTurned)).toBe(true)
      expect(text.includes(`Page ${index + 1} of ${pages.length}`)).toBe(
        index > 0
      )

      for (const piece of pieces.filter(({ isTurned }) => !isTurned)) {
        expect(piece.left + piece.width, piece.text).toBeLessThanOrEqual(width)
      }
    }

    for (const heading of [
      "1 Purpose & Master Design Spec",
      "2 Concept Synthesis & Selection",
      "2.1 Choice",
      "7 Conclusions & Recommendations",
    ]) {
      const page = pages.findIndex(
        ({ text }, index) => index > 1 && text.includes(heading)
      )

      expect(pages[1]!.text).toContain(`${heading} ${page + 1}`)
    }
  })

  it("prints nothing about the work, such as comments and marks", async () => {
    await write("CH-04", section("<b>Choice</b>", { approved: PUGH }))

    const [page] = await pagesOf({ chapter: "CH-04" })

    expect(page!.text).toContain("2.1 <b>Choice</b>")
    expect(page!.text).not.toMatch(/Comment|Contents|Draft/)
  })

  it("is named after the chapter, and CH-01 is the title sheet", async () => {
    const { fileName, content } = await contentOf({ chapter: "CH-04" })

    expect(fileName).toMatch(/^CH-04 Concept Synthesis & Selection - .+\.pdf$/)
    expect(content.titleSheet).toBeUndefined()
    expect(content.contents).toBeUndefined()
    expect(content.parts).toHaveLength(1)
    expect(
      (await contentOf({ chapter: "CH-01" })).content.titleSheet
    ).toBeDefined()
  })
})

describe("the attached files", () => {
  it("come after the chapters, and one that cannot be attached is named", async () => {
    vi.spyOn(console, "error").mockReturnValue()

    const { storage } = storageOf({
      stands: await samplePdf([{ text: "Stands" }]),
      lies: await samplePdf([{ text: "Lies", size: A3_LANDSCAPE }]),
      damaged: Buffer.from("%PDF-1.7 no more"),
      locked: await lockedPdf(),
    })

    const ids = [
      await addFile("stands.pdf", "stands"),
      await addFile("lies.pdf", "lies"),
      await addFile("damaged.pdf", "damaged"),
      await addFile("locked.pdf", "locked"),
    ]

    await holdFiles(ids)
    await attach(ids)

    const pages = await pagesOf({ chapter: "CH-10", storage })

    expect(pages).toHaveLength(7)
    expect(pages[1]!.text).toContain(
      "stands.pdf From X5 CAD files (X5, approved version 1)"
    )
    expect(pages[2]!.text).toContain("Stands")
    expect(pages[4]!.text).toContain("Lies")
    expect(pages[4]!.width).toBeGreaterThan(pages[4]!.height)

    for (const [index, name] of [
      [5, "damaged.pdf"],
      [6, "locked.pdf"],
    ] as const) {
      expect(pages[index]!.text).toContain(name)
      expect(pages[index]!.text).toContain("This file could not be attached.")
    }

    for (const [index, { text, pieces }] of pages.entries()) {
      expect(text).toContain(`Page ${index + 1} of 7`)
      expect(pieces.some(({ isTurned }) => isTurned)).toBe(true)
    }
  })

  it("are not even read when they are over 25 MB", async () => {
    const { storage, asks } = storageOf({})
    const id = await addFile("large.pdf", "large", LARGEST_FILE + 1)

    await holdFiles([id])
    await attach([id])

    const { files: found } = await contentOf({ storage })

    expect(found).toEqual([
      expect.objectContaining({
        name: "large.pdf",
        missing: "This file could not be attached.",
      }),
    ])
    expect(found[0]!.read).toBeUndefined()
    expect(asks).toEqual([])
  })

  it("are never those of another project, or that only a draft holds", async () => {
    const { storage, asks } = storageOf({})
    const drafted = await addFile("draft.pdf")
    const other = await addFile("other.pdf")

    await world.setWorkspace(team.workspace, { plan: "capstone_pro" })

    const elsewhere = await world.start(team.kwaku, team.workspace, {
      title: "Second peeler",
    })

    await database
      .update(files)
      .set({ projectId: elsewhere })
      .where(eq(files.id, other))

    const gone = {
      name: "Attached file",
      missing: "This part is no longer approved work.",
    }

    await holdFiles([other])
    await attach([other])
    expect((await contentOf({ storage })).files).toEqual([gone])

    await database.delete(toolRecords).where(eq(toolRecords.toolId, "X5"))
    await holdFiles([drafted], "draft")
    await attach([drafted])
    expect((await contentOf({ storage })).files).toEqual([gone])
    expect(asks).toEqual([])
  })
})

describe("who may download it", () => {
  it("is everyone with a role, also on a closed project, and nobody else", async () => {
    const giveRole = async (personId: string, role: Role) => {
      await database
        .insert(personProjectRoles)
        .values({ projectId: team.id, personId, role })

      return personId
    }

    const everyone = [
      team.kwaku,
      team.esi,
      team.lecturer,
      await giveRole(team.yaw, "Observer"),
      await giveRole(team.kofi, "Mentor"),
    ]

    const answers = async (actor: string) =>
      refused(contentOf({ actor }).then(() => undefined))

    for (const actor of everyone) {
      expect(await answers(actor)).toBe("it was not refused")
    }

    // IMHOGEN staff, and a lecturer who is not on it.
    expect(await answers(team.ama)).toBe(NOT_FOUND)
    expect(await answers(team.akua)).toBe(NOT_FOUND)

    await closeProject({
      ctx: ctx(team.kwaku),
      input: { projectId: team.id, reason: "The team stopped." },
      now: at(1),
    })

    for (const actor of everyone) {
      expect(await answers(actor)).toBe("it was not refused")
    }
  })

  it("refuses a chapter that is left out or does not exist, and a phase that has not opened", async () => {
    for (const chapter of ["CH-11", "02G-CH-04", "", "CH-04,CH-04"]) {
      expect(await refused(contentOf({ chapter }))).toBe(NOT_FOUND)
    }

    await write("CH-06", section("Kept"))
    // The third phase opened only the thesis.
    await database.insert(phaseSubmissions).values({
      projectId: team.id,
      workbook: "02C",
      submittedBy: team.kwaku,
      submittedAt: NOW,
      decision: "approved",
      decidedBy: team.lecturer,
      decidedAt: NOW,
      isThesisOnly: true,
      thesisOnlyReason: "No time left.",
      result: "not_feasible",
      resultFound: {
        found: "Not Currently Feasible",
        screen: { toolId: "X5", name: "CAD files" },
      },
      checkResults: [],
      limitValues: {},
    })

    for (const workbook of ["02D", "02E", "02F"] as const) {
      await putPhase(workbook, "skipped")
    }

    const { parts } = (await contentOf()).content

    expect(parts.some(({ heading }) => heading.includes("FEA"))).toBe(false)
    expect(await refused(contentOf({ chapter: "CH-06" }))).toBe(NOT_FOUND)

    await database
      .delete(projectPhases)
      .where(
        and(
          eq(projectPhases.projectId, team.id),
          eq(projectPhases.workbook, "02G")
        )
      )
    expect(await refused(contentOf())).toBe(NOT_FOUND)
    expect(
      await refused(
        thesisContent({
          ctx: ctx(team.kwaku),
          input: { projectId: "no project" },
        })
      )
    ).toBe(NOT_FOUND)
  })
})

describe("the watermark", () => {
  const watermark = async (chapter?: string) =>
    (await contentOf({ chapter })).look.watermark

  const approveThesis = async () => {
    await putPhase("02G", "in_review")
    await database.insert(phaseSubmissions).values({
      projectId: team.id,
      workbook: "02G",
      submittedBy: team.kwaku,
      submittedAt: at(30),
      checkResults: [],
      limitValues: {},
    })
    await submitThesis(database, {
      projectId: team.id,
      track: "AC-PD",
      workbook: "02G",
      by: team.kwaku,
      at: NOW,
    })
    await world.approve(team, team.lecturer, { workbook: "02G", now: at(31) })
  }

  it("stays off after the final approval on a plan that owes no fee, also once the plan ended", async () => {
    await world.setWorkspace(team.workspace, { plan: "capstone_pro" })
    expect((await world.detailsOf(team.id)).cleanCopyUnlockedAt).toBeNull()

    await approveThesis()
    expect((await world.detailsOf(team.id)).cleanCopyUnlockedAt).toEqual(at(31))

    await world.setWorkspace(team.workspace, { plan: "academy_free" })
    expect(await watermark()).toBeUndefined()
    expect(await watermark("CH-04")).toBeUndefined()
  })

  it("stays on after the same approval on Academy Free, before anyone was asked for the fee", async () => {
    // The live app while no account is connected.
    vi.stubEnv("VERCEL_ENV", "production")
    await approveThesis().finally(() => vi.unstubAllEnvs())
    expect((await world.detailsOf(team.id)).cleanCopyUnlockedAt).toBeNull()
    expect(await watermark()).toBe("IMHOGEN ACADEMY FREE")
    expect(await watermark("CH-04")).toBe("IMHOGEN ACADEMY FREE")
  })

  it("is on a chapter's ordinary PDF too, though single screens are clean", async () => {
    await world.setWorkspace(team.workspace, {
      ownLimits: { pdfWithoutWatermark: true },
    })
    await write("CH-04", section("Choice"))

    const lookOf = async (toolId: string) => {
      const [record] = await database
        .select({ id: toolRecords.id })
        .from(toolRecords)
        .where(
          and(
            eq(toolRecords.projectId, team.id),
            eq(toolRecords.toolId, toolId)
          )
        )

      const { look } = await screenContent({
        ctx: ctx(team.kwaku),
        input: { recordId: record!.id },
      })

      return look.watermark
    }

    expect(await lookOf("02G-CH-04")).toBe("IMHOGEN ACADEMY FREE")
    expect(await lookOf(DESIGN_BRIEF)).toBeUndefined()
  })
})
