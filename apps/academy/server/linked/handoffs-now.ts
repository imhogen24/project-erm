import type { Reader } from "@imhogen/engine/permissions"
import { eq } from "drizzle-orm"

import { projects } from "@/db/schema"
import type { HandoffsNow } from "@/lib/handoff-status"
import { whyNotLinked } from "@/server/phases/read-road"

import { linksFrom } from "./links"
import { statusOf } from "./project-results"

const CLOSING = "04H"

// What became of the handoffs of a research project. It is read each time, as a design
// can be started or closed at any moment. It checks nobody's rights: the caller does.
export async function handoffsNow(
  database: Reader,
  projectId: string
): Promise<HandoffsNow | undefined> {
  const [project] = await database
    .select({ id: projects.id, serviceTrack: projects.serviceTrack })
    .from(projects)
    .where(eq(projects.id, projectId))

  if (!project) {
    return undefined
  }

  const links = await linksFrom(database, projectId)
  const ids = new Set(links.map(({ link }) => link.resultId))

  return {
    isBlocked: (await whyNotLinked(database, project)) !== undefined,
    projects: Object.fromEntries(
      [...ids].flatMap((id) => {
        const { status, linked } = statusOf(links, CLOSING, id)

        return linked
          ? [[id, { code: linked.code, isFinished: status === "finished" }]]
          : []
      })
    ),
  }
}
