import type { ActionContext } from "@imhogen/engine/context"
import { rolesOn, type Reader } from "@imhogen/engine/permissions"
import { eq } from "drizzle-orm"

import { projects, type ProjectLink } from "@/db/schema"
import { carriedRows, compareFacts } from "@/lib/carried-changes"
import { readCarried, type CarriedResult } from "@/lib/carried-result"
import type { OriginView } from "@/lib/origin-view"
import { phaseCode } from "@/lib/phase-changes"
import { projectPath } from "@/lib/project-paths"
import { phaseOfRoute, phaseTitle, type Phase } from "@/lib/project-routes"
import { finalApprovalOf } from "@/server/projects/finish-project"
import { personOf } from "@/server/projects/project-people"
import { openProject, type Project } from "@/server/projects/with-project"

import { sendsMachinesTo } from "./finished-machines"
import { linkRules, type LinkRules } from "./link-rules"
import { linkOf } from "./links"
import { resultNow } from "./project-results"

export type Origin = {
  link: ProjectLink
  source: Project
  // The phase of the source the result is in.
  phase: Phase
  // The result as it was when the project started.
  carried: CarriedResult
}

// The link a project was started by, with its source project and what it carried. None
// for one that was not started from another. It checks nobody's rights: the caller does.
export async function originOf(
  database: Reader,
  projectId: string
): Promise<Origin | undefined> {
  const link = await linkOf(database, projectId)

  if (!link) {
    return undefined
  }

  const [source] = await database
    .select()
    .from(projects)
    .where(eq(projects.id, link.sourceProjectId))

  return {
    link,
    // The database keeps the source of a link, and a source keeps its route.
    source: source!,
    phase: phaseOfRoute(source!.serviceTrack, link.workbook)!,
    carried: readCarried(link.carried),
  }
}

// What became of the carried facts in the source, from its approval in force.
async function sinceStart(
  database: Reader,
  { link, source, phase, carried }: Origin,
  lookup: LinkRules["resultsIn"]
): Promise<Pick<OriginView, "facts" | "hasChanged" | "note">> {
  const asCarried = { facts: carriedRows(carried.facts), hasChanged: false }
  const now = await resultNow(database, source, phase, link.resultId, lookup)

  if (!now) {
    return asCarried
  }

  if (!now.result) {
    return {
      ...asCarried,
      note: `${link.resultId} is no longer in ${phaseCode(phase)}.`,
    }
  }

  const { rows, hasChanged } = compareFacts(carried.facts, now.result.facts)

  return {
    facts: rows,
    hasChanged,
    note: hasChanged
      ? `${phaseCode(phase)} changed after this project started. It is now version ${now.version}.`
      : undefined,
  }
}

// What a project was started from and what it brought, for whoever is on it. Of the
// source they learn its title and ID, and this one result. None for a project with no
// link.
export async function readOrigin({
  ctx,
  input: { projectId },
  rules = linkRules,
}: {
  ctx: ActionContext
  input: { projectId: string }
  rules?: LinkRules
}): Promise<OriginView | undefined> {
  const { project } = await openProject({ ctx, input: { projectId } })

  const { database, actor } = ctx
  const origin = await originOf(database, projectId)

  if (!origin) {
    return undefined
  }

  const { link, source, phase, carried } = origin
  const mayOpen = (await rolesOn(database, actor, source.id)).length > 0
  const starter = await personOf(database, link.startedBy)

  const isBack =
    project.status === "completed" &&
    sendsMachinesTo(source.serviceTrack, project.serviceTrack)

  const refused = isBack
    ? await rules.whyNotLinked(database, project)
    : undefined

  return {
    source: {
      title: source.name,
      code: source.requestId,
      ...(mayOpen && { path: projectPath(source.id) }),
    },
    result: { id: carried.id, name: carried.name },
    phase: phaseTitle(phase),
    version: link.version,
    started: { at: link.startedAt, by: starter.name },
    ...(isBack && {
      sentBack: refused
        ? { refused }
        : { at: (await finalApprovalOf(database, project))?.at },
    }),
    ...(await sinceStart(database, origin, rules.resultsIn)),
  }
}
