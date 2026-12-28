import { randomUUID } from "node:crypto"
import { rm, writeFile } from "node:fs/promises"
import path from "node:path"

import { readPdf } from "@imhogen/engine/testing/read-pdf"
import {
  samplePdf,
  tablePdf,
  textAfterPdf,
} from "@imhogen/engine/testing/sample-files"
import { eq } from "drizzle-orm"

import { files, toolRecords } from "@/db/schema"
import { EDDMS_QA } from "@/lib/tool-id"
import { saveScreen } from "@/server/phases/save-screen"

import { addUpload, asPerson, signIn, withDatabase } from "./support/data"
import { expect, test } from "./support/test"
import { makeThesis } from "./support/thesis"

const FOLDER = path.join(import.meta.dirname, "../public/seed-files")

const MISSING = "This file could not be attached."

// The helper is stopped after 8 seconds with one file. An app that read the file
// itself would answer nobody for longer than that. A busy computer is only slow.
const HELD_UP = 7000

// In the built app: the helper that reads the files is started there from a copy.
test("the built app attaches a file, and answers others while it stops a hostile one", async ({
  page,
}) => {
  test.slow()

  const { project, leader } = await makeThesis()
  const run = randomUUID().slice(0, 8)

  const attached = [
    // One would end the app, and one would keep it busy for minutes.
    { name: "table.pdf", bytes: await tablePdf(200_000_000) },
    { name: "letters.pdf", bytes: await textAfterPdf("a".repeat(5_000_000)) },
    { name: "stands.pdf", bytes: await samplePdf([{ text: "Stands" }]) },
  ].map((file) => ({ ...file, key: `test-${run}-${file.name}` }))

  try {
    const ids: string[] = []

    for (const { name, key, bytes } of attached) {
      await writeFile(path.join(FOLDER, key), bytes)

      const { id } = await addUpload(leader.id, project.id, {
        key,
        name,
        contentType: "application/pdf",
      })

      ids.push(id)
    }

    await withDatabase(async (database) => {
      // Read from the folder of the sample files, as there is no storage here.
      await database
        .update(files)
        .set({ storage: "seed" })
        .where(eq(files.projectId, project.id))

      await database.insert(toolRecords).values({
        projectId: project.id,
        toolId: EDDMS_QA,
        state: "locked",
        payload: {
          drawings: ids.map((id, index) => ({
            id: `DWG-0${index + 1}`,
            title: "A drawing",
            file: `file:${id}`,
          })),
        },
      })

      await saveScreen({
        ctx: asPerson(database, leader),
        input: {
          projectId: project.id,
          toolId: "02G-CH-10",
          values: {
            sections: [{ heading: "Drawings", text: "They follow." }],
            attachments: ids.map((id) => `${EDDMS_QA}:${id}`).join(", "),
          },
        },
      })
    })

    await signIn(page, leader.email)

    let isDone = false

    const download = page.request
      .get(`/api/projects/${project.id}/thesis/pdf?chapter=CH-10`)
      .finally(() => {
        isDone = true
      })

    let slowest = 0
    let answers = 0

    while (!isDone) {
      const start = performance.now()
      const other = await page.request.get("/api/auth/ok")

      expect(other.ok()).toBe(true)
      slowest = Math.max(slowest, performance.now() - start)
      answers += 1
      await page.waitForTimeout(50)
    }

    const given = await download

    expect(given.status()).toBe(200)
    expect(answers).toBeGreaterThan(10)
    expect(slowest).toBeLessThan(HELD_UP)

    const pages = await readPdf(await given.body())

    expect(pages).toHaveLength(5)

    for (const [index, name] of ["table.pdf", "letters.pdf"].entries()) {
      expect(pages[index + 1]!.text).toContain(name)
      expect(pages[index + 1]!.text).toContain(MISSING)
    }

    expect(pages[3]!.text).toContain("stands.pdf")
    expect(pages[3]!.text).not.toContain(MISSING)
    expect(pages[4]!.text).toContain("Stands")
    expect(pages[4]!.text).toContain("Page 5 of 5")
    expect(
      pages.every(({ pieces }) => pieces.some(({ isTurned }) => isTurned))
    ).toBe(true)
  } finally {
    for (const { key } of attached) {
      await rm(path.join(FOLDER, key), { force: true })
    }
  }
})
