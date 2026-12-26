import {
  addComment,
  listComments,
  whyNoComment,
} from "@imhogen/engine/comments/comments"
import { currentRecordId } from "@imhogen/engine/records/screen"
import { rolesOn } from "@imhogen/engine/permissions"

import type { Database } from "@/db"
import { saveScreen } from "@/server/phases/save-screen"
import { writeRefusal } from "@/server/phases/write-refusal"
import { isStudentRole } from "@/server/projects/project-people"

import { seededScreens } from "./seed-data"
import { sampleProject, type IdOf } from "./seed-supervisors"

// The screens the sample teams filled in, and the comment on one of them. Runs
// after seedProjects, which opens the phase they are in. A screen that has a
// record is left alone, and so is a project someone closed, moved to another route
// or took the writer off by hand.
export async function seedScreens(
  database: Database,
  idOf: IdOf
): Promise<void> {
  for (const team of seededScreens) {
    await seedTeam(database, team, idOf)
  }
}

async function seedTeam(
  database: Database,
  { requestId, records, comment }: (typeof seededScreens)[number],
  idOf: IdOf
) {
  const project = await sampleProject(database, requestId)

  if (!project) {
    return
  }

  const projectId = project.id

  for (const { by, toolId, values } of records) {
    const actor = await idOf(by.email)
    const screen = { projectId, toolId }

    if (
      !(await currentRecordId(database, projectId, toolId)) &&
      (await rolesOn(database, actor, projectId)).some(isStudentRole) &&
      !(await writeRefusal(database, actor, screen))
    ) {
      await saveScreen({
        ctx: { database, actor },
        input: { ...screen, values },
      })
    }
  }

  if (comment) {
    await addThread(database, projectId, comment, idOf)
  }
}

async function addThread(
  database: Database,
  projectId: string,
  {
    toolId,
    by,
    body,
    reply,
  }: NonNullable<(typeof seededScreens)[number]["comment"]>,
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

  const [thread] = threads

  const { id: parentId } =
    thread ?? (await addComment({ ctx: author, input: { recordId, body } }))

  if (
    !thread &&
    !(await whyNoComment(database, answers.actor, { projectId, toolId }))
  ) {
    await addComment({
      ctx: answers,
      input: { recordId, parentId, body: reply.body },
    })
  }
}
