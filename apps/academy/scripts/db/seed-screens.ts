import { stat } from "node:fs/promises"
import path from "node:path"

import {
  addComment,
  listComments,
  whyNoComment,
} from "@imhogen/engine/comments/comments"
import { commentRowsOf } from "@imhogen/engine/comments/comment-rows"
import { getRecord } from "@imhogen/engine/records/get-record"
import { currentRecordId } from "@imhogen/engine/records/screen"
import { rolesOn } from "@imhogen/engine/permissions"

import type { Database } from "@/db"
import { files, type JsonObject } from "@/db/schema"
import { tableOf } from "@/lib/gate"
import { saveScreen } from "@/server/phases/save-screen"
import { writeRefusal } from "@/server/phases/write-refusal"
import { isStudentRole } from "@/server/projects/project-people"

import type { SeedScreens } from "./seed-data"
import { sampleProject, type IdOf } from "./seed-supervisors"

type Team = SeedScreens

// The screens the sample teams filled in, and a comment on a row of two of them.
// Runs after seedProjects, which opens the phase they are in, and once more for the
// screens of a second phase, after seedApprovals. A screen that has a record is left
// alone, and so is a project someone closed, moved to another route or took the
// writer off by hand.
export async function seedScreens(
  database: Database,
  idOf: IdOf,
  teams: SeedScreens[]
): Promise<void> {
  for (const team of teams) {
    await seedTeam(database, team, idOf)
  }
}

async function seedTeam(
  database: Database,
  { requestId, records, comment }: Team,
  idOf: IdOf
) {
  const project = await sampleProject(database, requestId)

  if (!project) {
    return
  }

  const projectId = project.id

  await fillScreens(database, { projectId, requestId, records }, idOf)

  if (comment) {
    await addThread(database, projectId, comment, idOf)
  }
}

// Fills in each screen that has no record yet and that its student may write now.
export async function fillScreens(
  database: Database,
  {
    projectId,
    requestId,
    records,
  }: { projectId: string } & Pick<Team, "requestId" | "records">,
  idOf: IdOf
): Promise<void> {
  for (const { by, toolId, values, drawings = [], pdfs = [] } of records) {
    const actor = await idOf(by.email)
    const screen = { projectId, toolId }

    if (
      !(await currentRecordId(database, projectId, toolId)) &&
      (await rolesOn(database, actor, projectId)).some(isStudentRole) &&
      !(await writeRefusal(database, actor, screen))
    ) {
      const drawn: JsonObject = {}
      // Each project has files of its own that open the same picture.
      const copy = requestId.toLowerCase().replaceAll("-", "")

      for (const { field, name } of pdfs) {
        drawn[field] = await addFile(
          database,
          { actor, projectId, name, copy },
          "pdf"
        )
      }

      for (const { field, cell, picture } of drawings) {
        const drawing = await addDrawing(database, {
          actor,
          projectId,
          name: picture,
          copy,
        })

        drawn[field] = cell
          ? tableOf({ ...values, ...drawn }, field).map((row, index) =>
              index === cell.row ? { ...row, [cell.column]: drawing } : row
            )
          : drawing
      }

      await saveScreen({
        ctx: { database, actor },
        input: {
          ...screen,
          values: { ...values, ...drawn },
        },
      })
    }
  }
}

const contentTypes = {
  json: "application/json",
  png: "image/png",
  pdf: "application/pdf",
}

type SampleFile = {
  actor: string
  projectId: string
  name: string
  copy: string
}

// A sample file, which is kept with the app in public/seed-files, so no storage is needed
// to open it.
async function addFile(
  database: Database,
  { actor, projectId, name, copy }: SampleFile,
  ending: keyof typeof contentTypes
) {
  const { size } = await stat(
    path.join(process.cwd(), "public", "seed-files", `${name}.${ending}`)
  )

  // There already when its record was taken away by hand.
  const [file] = await database
    .insert(files)
    .values({
      storage: "seed",
      key: `${name}--${copy}.${ending}`,
      name: `${name}.${ending}`,
      size,
      contentType: contentTypes[ending],
      uploadedBy: actor,
      projectId,
    })
    .onConflictDoUpdate({ target: files.key, set: { projectId } })
    .returning({ id: files.id })

  return `file:${file!.id}`
}

// The two files of a sample drawing.
const addDrawing = async (database: Database, file: SampleFile) => ({
  scene: await addFile(database, file, "json"),
  image: await addFile(database, file, "png"),
})

async function addThread(
  database: Database,
  projectId: string,
  { toolId, row, by, body, reply }: NonNullable<SeedScreens["comment"]>,
  idOf: IdOf
) {
  const recordId = await currentRecordId(database, projectId, toolId)
  const author = { database, actor: await idOf(by.email) }
  const answers = { database, actor: await idOf(reply.by.email) }

  if (
    !recordId ||
    (await whyNoComment(database, author.actor, { projectId, toolId }))
  ) {
    return
  }

  const threads = await listComments({ ctx: author, input: { recordId } })

  // Null for someone who is no longer on the project.
  if (!threads) {
    return
  }

  if (threads.some((thread) => thread.body === body)) {
    return
  }

  const rows = await commentRowsOf(
    database,
    await getRecord({ ctx: author, input: { recordId } })
  )

  // Someone removed the row by hand.
  if (!rows.some(({ field, key }) => field === row.field && key === row.key)) {
    return
  }

  const added = await addComment({
    ctx: author,
    input: { recordId, body, row },
  })

  if (!(await whyNoComment(database, answers.actor, { projectId, toolId }))) {
    await addComment({
      ctx: answers,
      input: { recordId, parentId: added.id, body: reply.body },
    })
  }
}
