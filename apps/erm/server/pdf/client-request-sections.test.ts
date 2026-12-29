import { afterAll, beforeEach, describe, expect, it } from "vitest"

import type { Role } from "@/db/schema"
import {
  createTestDatabase,
  resetTestData,
  restoreSystemPerson,
} from "@/db/testing"
import type { ClientAnswers } from "@/lib/client-request-form"
import { createFakeTransport } from "@/server/email/email"
import {
  resubmitClientRequest,
  startClientProject,
} from "@/server/intake/client-requests"
import { getClientRequestPreview } from "@/server/intake/preview"
import { registerD11 } from "@/server/intake/testing"
import {
  decideChange,
  requestChange,
} from "@imhogen/engine/change-requests/change-requests"
import { fileReference } from "@imhogen/engine/fields/file-reference"
import { recordUpload } from "@imhogen/engine/files/uploads"
import { PermissionDeniedError } from "@imhogen/engine/permissions"
import { missingFrom, readPdf } from "@imhogen/engine/testing/read-pdf"
import { defineTool } from "@imhogen/engine/tools/define-tool"
import { tools } from "@imhogen/engine/tools/registry"

import { fonts } from "./fonts"
import { recordContent, recordPdf } from "./record-pdf"

const database = createTestDatabase()

registerD11()

tools.registerTool(
  defineTool({
    id: "D1.3",
    name: "Received Request Record",
    workbook: "wb01",
    fields: [{ key: "summary", label: "Summary", type: "longText" }],
  })
)

const tier1: ClientAnswers = {
  organization_name: "Tema Foods Ltd",
  contact_person: "Kwaku Ampofo, Plant Manager",
  email: "kwaku@temafoods.example",
  phone_number: "0244318075",
  site_location: "Tema Industrial Area, Accra",
  project_scope: ["Product Design"],
  project_title: "Juice pasteuriser upgrade",
  primary_objective: "Raise output from 2,000 to 3,500 litres an hour.",
  material_inputs: "Orange juice, plate heat exchanger",
  energy_and_information_inputs: "Steam from the boiler, 415 V supply",
  transformation: "Heat juice to 85 C, hold 15 seconds, then cool",
  outputs: "Pasteurised juice at 3,500 litres an hour",
}

const tier3: ClientAnswers = {
  organization_name: "Tarkwa Mines",
  contact_person: "Abena Owusu, Maintenance Lead",
  email: "abena@tarkwa.example",
  phone_number: "0201234567",
  site_location: "Pump station 3, Tarkwa",
  input_material_type: "Physical Part / Machine",
  asset_condition: "In service, no drawings kept since 2004",
  drafting_services: ["3D Solid Modeling (STEP/IGES)"],
  end_goal: "Spare parts drawings",
  drafting_standard: "ISO",
  output_formats: ["PDF", "STEP"],
}

async function addPerson(name: string, projectId?: string, role?: Role) {
  const { rows } = await database.pool.query<{ id: string }>(
    "INSERT INTO people (name, email) VALUES ($1, $2) RETURNING id",
    [name, `${name.toLowerCase()}-${crypto.randomUUID()}@example.com`]
  )

  if (projectId && role) {
    await database.pool.query(
      "INSERT INTO person_project_roles (person_id, project_id, role) VALUES ($1, $2, $3)",
      [rows[0]!.id, projectId, role]
    )
  }

  return rows[0]!.id
}

async function addClient() {
  const { rows } = await database.pool.query<{ id: string }>(
    "INSERT INTO people (name, email, email_verified, account_type) VALUES ('Kwaku', $1, true, 'client') RETURNING id",
    [`kwaku-${crypto.randomUUID()}@example.com`]
  )

  return rows[0]!.id
}

async function upload(personId: string, name: string) {
  const file = await recordUpload(database, personId, {
    key: crypto.randomUUID(),
    name,
    size: 2048,
    contentType: "application/pdf",
  })

  return fileReference(file.id)
}

async function d11Of(projectId: string) {
  const { rows } = await database.pool.query<{ id: string }>(
    "SELECT id FROM tool_records WHERE project_id = $1 AND tool_id = 'D1.1'",
    [projectId]
  )

  return rows[0]!.id
}

// A project the client started, with its OM and PM.
async function start(
  answers = tier1,
  track: "Tier_1" | "Tier_3" = "Tier_1",
  fileNames: string[] = []
) {
  const client = await addClient()
  const files: string[] = []

  for (const name of fileNames) {
    files.push(await upload(client, name))
  }

  const projectId = await startClientProject(database, client, track, answers, {
    files,
    baseURL: "https://erm.example.com",
    transport: createFakeTransport(),
  })

  const om = await addPerson("Kwabena", projectId, "OM")
  const pm = await addPerson("Ama", projectId, "PM")
  const recordId = await d11Of(projectId)

  async function approveChange() {
    const request = await requestChange({
      ctx: { database, actor: om },
      input: { recordId, reason: "The title is out of date" },
    })

    await decideChange({
      ctx: { database, actor: pm },
      input: { requestId: request.id, decision: { outcome: "approved" } },
    })
  }

  return { client, projectId, om, pm, recordId, files, approveChange }
}

// The names of the fonts a PDF is drawn in.
function fontsIn(content: Buffer) {
  return [
    ...content.toString("latin1").matchAll(/\/BaseFont \/([\w+-]+)/g),
  ].map(([, name]) => name!)
}

async function sectionsFor(person: string, recordId: string) {
  return (await recordContent(database, person, recordId)).content.sections
}

async function titlesFor(person: string, recordId: string) {
  return (await sectionsFor(person, recordId)).map(({ title }) => title)
}

// The label and answer of every line, a long one as one line again.
async function answersFor(person: string, recordId: string) {
  return (await sectionsFor(person, recordId)).flatMap((section) =>
    section.kind === "rows"
      ? section.rows.map(({ label, value }) => [section.title, label, value])
      : []
  )
}

beforeEach(async () => {
  await resetTestData(database)
  await restoreSystemPerson(database)
})

afterAll(async () => {
  await database.pool.end()
})

describe("the PDF of D1.1", () => {
  it("holds a Tier 1 client's answers before the files, in the page's order", async () => {
    const { om, recordId } = await start(tier1, "Tier_1", ["layout.pdf"])

    // Request status is a field of the test's own D1.1 only.
    expect(
      (await titlesFor(om, recordId)).filter((title) => title !== "Details")
    ).toEqual(["Contact", "Project", "Systems", "Submission", "Attached files"])

    expect(await answersFor(om, recordId)).toEqual(
      expect.arrayContaining([
        ["Contact", "Organisation", "Tema Foods Ltd"],
        ["Project", "Title", "Juice pasteuriser upgrade"],
        ["Project", "Budget", "Not given"],
        ["Systems", "Outputs", "Pasteurised juice at 3,500 litres an hour"],
      ])
    )
  })

  it("holds a Tier 3 client's answers", async () => {
    const { om, recordId } = await start(tier3, "Tier_3")

    expect((await titlesFor(om, recordId)).slice(0, 4)).toEqual([
      "Contact",
      "Source asset",
      "Drafting",
      "Submission",
    ])
    expect((await titlesFor(om, recordId)).at(-1)).toBe("Attached files")
    expect(await answersFor(om, recordId)).toContainEqual([
      "Drafting",
      "Output formats",
      "PDF, STEP",
    ])
  })

  it("gives the client and the OM every answer of their page", async () => {
    const { client, om, projectId, recordId } = await start()

    for (const person of [client, om]) {
      const page = await getClientRequestPreview(database, person, projectId)

      const onPage = page!.groups.flatMap((group) =>
        group.rows.map(({ label, value }) => [
          group.title,
          label,
          value === "" ? "Not given" : value,
        ])
      )

      expect(onPage.length).toBeGreaterThan(15)
      expect(
        (await answersFor(person, recordId)).slice(0, onPage.length)
      ).toEqual(onPage)
    }
  })

  it("holds an answer the ERM has no label for", async () => {
    const { om, projectId, recordId } = await start()

    await database.pool.query(
      `UPDATE intake_submissions SET submission = submission || '{"power_source": "Solar"}' WHERE project_id = $1`,
      [projectId]
    )

    expect(await answersFor(om, recordId)).toContainEqual([
      "Other answers",
      "Power source",
      "Solar",
    ])
  })

  it("marks what the client changed and the files they added or removed", async () => {
    const { client, om, projectId, recordId, files, approveChange } =
      await start(tier1, "Tier_1", ["layout.pdf", "old photo.pdf"])

    await approveChange()
    await resubmitClientRequest(
      database,
      client,
      projectId,
      { ...tier1, project_title: "Juice line upgrade" },
      [files[0]!, await upload(client, "nameplate.pdf")]
    )

    const answers = await answersFor(om, recordId)

    expect(answers).toContainEqual([
      "Project",
      "Title",
      "Juice line upgrade\nWas: Juice pasteuriser upgrade",
    ])
    expect(
      answers.filter(([, , value]) => value!.includes("Was: "))
    ).toHaveLength(1)
    expect(answers.filter(([title]) => title === "Changed files")).toEqual([
      ["Changed files", "nameplate.pdf", "Added"],
      ["Changed files", "old photo.pdf", "Removed"],
    ])

    const titles = await titlesFor(om, recordId)

    expect(titles.indexOf("Changed files")).toBe(
      titles.indexOf("Submission") + 1
    )
  })

  it("holds the last saved answers, unmarked, while the client may change them", async () => {
    const { client, om, projectId, recordId, approveChange } = await start()

    await approveChange()
    await resubmitClientRequest(
      database,
      client,
      projectId,
      { ...tier1, project_title: "Juice line upgrade" },
      []
    )
    await approveChange()

    for (const person of [client, om]) {
      expect(await answersFor(person, recordId)).toContainEqual([
        "Project",
        "Title",
        "Juice line upgrade",
      ])
    }
  })

  it("says so on a project without a web form, and still lists the files", async () => {
    const { om, projectId, recordId } = await start(tier1, "Tier_1", [
      "layout.pdf",
    ])

    await database.pool.query(
      "DELETE FROM intake_submissions WHERE project_id = $1",
      [projectId]
    )

    const sections = await sectionsFor(om, recordId)

    expect(sections[0]).toEqual({
      kind: "text",
      title: "",
      text: "This project has no web form.",
    })
    expect(sections.at(-1)!.title).toBe("Attached files")

    const pages = await readPdf(
      (await recordPdf(database, om, recordId)).content
    )

    expect(pages[0]!.text).toContain("This project has no web form.")
  })

  it("prints an answer longer than a page in full", async () => {
    const words = Array.from({ length: 2000 }, (_, index) => `w${index}`)

    const { om, projectId, recordId } = await start()

    // Longer than the ERM's own form takes: the website sets its own limits.
    await database.pool.query(
      `UPDATE intake_submissions SET submission = submission || jsonb_build_object('transformation', $2::text) WHERE project_id = $1`,
      [projectId, words.join(" ")]
    )

    const pages = await readPdf(
      (await recordPdf(database, om, recordId)).content
    )

    const printed = new Set(pages.flatMap(({ text }) => text.split(/\s+/)))

    expect(pages.length).toBeGreaterThan(1)
    expect(words.filter((word) => !printed.has(word))).toEqual([])
    expect(printed.has("Pasteurised")).toBe(true)
  })

  it("keeps long links, words and file names in their place, over several lines", async () => {
    const link = `https://maps.example.com/${"plant-location/".repeat(12)}end`
    const wide = "W".repeat(120)
    const signs = "@%".repeat(60)
    const fileName = `${"site-photo-of-the-boiler-house-".repeat(5)}north.pdf`
    const fileLink = `https://files.example.com/${"boiler-house/".repeat(15)}north.pdf`

    const { om, projectId, recordId } = await start({
      ...tier1,
      site_location: link,
      outputs: wide,
      transformation: signs,
    })

    await database.pool.query(
      `UPDATE tool_records SET payload = jsonb_build_object('attachedFiles', jsonb_build_array(
         jsonb_build_object('label', $2::text, 'dateUploaded', '2026-11-01', 'fileLink', $3::text)))
       WHERE project_id = $1 AND tool_id = 'D1.1'`,
      [projectId, fileName, fileLink]
    )

    const pages = await readPdf(
      (await recordPdf(database, om, recordId)).content
    )

    for (const { pieces, width } of pages) {
      for (const piece of pieces) {
        expect(piece.left + piece.width).toBeLessThanOrEqual(width - 39)

        // Nothing runs over what stands beside it on the same line.
        for (const other of pieces) {
          if (other.foot === piece.foot && other.left > piece.left) {
            expect(piece.left + piece.width).toBeLessThanOrEqual(
              other.left + 0.5
            )
          }
        }
      }
    }

    const printed = pages.map(({ text }) => text.replaceAll(" ", "")).join("")

    for (const text of [link, wide, signs]) {
      expect(printed).toContain(text)
    }

    // The columns of Attached files are read line by line, so each by its place.
    const last = pages.at(-1)!.pieces

    const columnFrom = (heading: string) => {
      const { left, foot } = last.find(({ text }) => text === heading)!

      return last
        .filter((piece) => piece.foot < foot && Math.abs(piece.left - left) < 1)
        .map(({ text }) => text)
        .join("")
    }

    expect(columnFrom("Label")).toContain(fileName)
    expect(columnFrom("File link")).toContain(fileLink)
  })

  it("prints the signs and letters clients type", async () => {
    const typed = {
      budget_expectations: "GH₵ 50,000",
      primary_objective: "Gap ≤ 5 mm, heat to ≥ 85 °C",
      contact_person: "Kɔfi Ɛsi, ɛdwuma",
    }

    const { om, recordId } = await start({ ...tier1, ...typed })
    const { content } = await recordPdf(database, om, recordId)
    const text = (await readPdf(content)).map((page) => page.text).join(" ")

    for (const answer of Object.values(typed)) {
      expect(text).toContain(answer)
      expect(missingFrom(fonts.regular, answer)).toEqual([])
      expect(missingFrom(fonts.bold, answer)).toEqual([])
    }

    expect(fontsIn(content).join()).not.toContain("Helvetica")
    expect(fontsIn(content)).toEqual(
      expect.arrayContaining([expect.stringContaining("DejaVu")])
    )
  })

  // Without it, such a sign was drawn as others, over the text beside it.
  it("prints one box for a sign the font has not", async () => {
    const { om, recordId } = await start({
      ...tier1,
      outputs: "Line 1 👍🏽 ok 漢 ₵5 ❤️ done 👨‍👩‍👧 end",
    })

    const { content } = await recordPdf(database, om, recordId)
    const text = (await readPdf(content)).map((page) => page.text).join(" ")

    expect(text).toContain("Line 1 □ ok □ ₵5 ❤ done □ end")
    expect(fontsIn(content).join()).not.toContain("Helvetica")
    expect(missingFrom(fonts.regular, "□")).toEqual([])
    expect(missingFrom(fonts.bold, "□")).toEqual([])
  })

  it("refuses a Finance Officer and somebody on another project", async () => {
    const { projectId, recordId } = await start()
    const other = await start()
    const finance = await addPerson("Fay", projectId, "FO")

    for (const person of [finance, other.om]) {
      await expect(
        recordPdf(database, person, recordId)
      ).rejects.toBeInstanceOf(PermissionDeniedError)
    }
  })
})

it("leaves the PDF of another tool as it was, in Helvetica", async () => {
  const { om, projectId } = await start()

  const { rows } = await database.pool.query<{ id: string }>(
    `INSERT INTO tool_records (project_id, tool_id, state, payload)
     VALUES ($1, 'D1.3', 'locked', '{"summary": "A juice line"}') RETURNING id`,
    [projectId]
  )

  expect(await answersFor(om, rows[0]!.id)).toEqual([
    ["Details", "Summary", "A juice line"],
  ])
  expect(await titlesFor(om, rows[0]!.id)).toEqual(["Details"])

  const used = fontsIn((await recordPdf(database, om, rows[0]!.id)).content)

  expect(used.length).toBeGreaterThan(0)
  expect(used.filter((name) => !name.startsWith("Helvetica"))).toEqual([])
})
