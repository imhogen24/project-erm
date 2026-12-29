import { people, personProjectRoles } from "@imhogen/engine/db/schema"
import type { Database } from "@imhogen/engine/db"
import type { Reader } from "@imhogen/engine/permissions"
import { getTool } from "@imhogen/engine/tools/registry"
import { eq } from "drizzle-orm"

import { sectionsOf } from "@/lib/chapter-problems"
import { isMarked, type OfThesis } from "@/lib/thesis"
import { materialOf, type Material } from "@/server/ai/approved-work/material"
import { privateIn } from "@/server/ai/approved-work/private-cells"
import { readParts } from "@/server/ai/approved-work/rows"
import {
  approvedWorkOf,
  type ProjectOnRoute,
} from "@/server/thesis/approved-work"
import { limitationsOf } from "@/server/thesis/limitations"
import { offeredFrom } from "@/server/thesis/offered-work"

import { chapterRecord } from "./chapter-record"
import { limitationRows } from "./limitation-rows"

export type ChapterMaterial = Material & {
  // The codes the chapter's list offers.
  offered: ReadonlySet<string>
}

const peopleOn = async (database: Reader, projectId: string) =>
  (
    await database
      .select({ name: people.name })
      .from(personProjectRoles)
      .innerJoin(people, eq(people.id, personProjectRoles.personId))
      .where(eq(personProjectRoles.projectId, projectId))
  ).map(({ name }) => name)

async function materialIn(
  database: Reader,
  project: ProjectOnRoute,
  { toolId, name, mustHold, from }: OfThesis
): Promise<ChapterMaterial> {
  const work = await approvedWorkOf(database, project)
  const isPrivate = privateIn(await peopleOn(database, project.id))

  const parts = readParts(work, {
    fieldsOf: (id) => getTool(id)?.fields ?? [],
    isPrivate,
  })

  const about = work
    .filter(({ phase }) => from.length === 0 || from.includes(phase.workbook))
    .flatMap((phase) => phase.parts.map(({ code }) => code))

  const offered = new Set(offeredFrom(work, toolId)?.parts)

  const limitations = isMarked(toolId, "L")
    ? await limitationsOf(database, project)
    : undefined

  const record = await chapterRecord(database, project.id, toolId)

  const material = materialOf({
    head: {
      chapter: name,
      mustHold,
      sections: sectionsOf(record?.payload)
        .filter(({ heading }) => heading !== "" && !isPrivate(heading))
        .map(({ heading, text }) => ({ heading, hasText: text !== "" })),
    },
    parts,
    about: new Set(about),
    mayPick: offered,
    ...(limitations && {
      always: {
        name: "limitations",
        rows: limitationRows(limitations, parts, isPrivate),
      },
    }),
  })

  return { ...material, offered }
}

// What is sent for a chapter, all of it at one moment, so a phase approved meanwhile is
// never half in it.
export const chapterMaterial = (
  database: Database,
  project: ProjectOnRoute,
  chapter: OfThesis
): Promise<ChapterMaterial> =>
  database.transaction(
    (transaction) => materialIn(transaction, project, chapter),
    { isolationLevel: "repeatable read", accessMode: "read only" }
  )
