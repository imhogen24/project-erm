import type { Reader } from "@imhogen/engine/permissions"
import { eq } from "drizzle-orm"

import { workspaces, type ProjectDetails } from "@/db/schema"
import type { ProjectResult } from "@/lib/linked-rows"
import { notActiveRefusal } from "@/lib/screen-refusals"
import { whyNoNewProject } from "@/server/projects/create-project"
import { mayStartLinked, type Project } from "@/server/projects/with-project"

import { beingChanged, ROUTE_NOT_OPEN, startedAlready } from "./linked-errors"
import type { LinkRules } from "./link-rules"

export type StartingFrom = {
  project: Project
  details: Pick<ProjectDetails, "workspaceId">
}

// Why this one result cannot start a project, whatever the plan has room for.
export async function whyNotThis(
  database: Reader,
  project: Project,
  { result, phase, status, isChanging }: ProjectResult,
  { open, whyNotLinked }: LinkRules
): Promise<string | undefined> {
  if (!mayStartLinked(project)) {
    return notActiveRefusal(project.status)
  }

  const blocked = await whyNotLinked(database, project)

  if (blocked) {
    return blocked
  }

  if (status !== "waiting") {
    return startedAlready(result.id)
  }

  if (isChanging) {
    return beingChanged(phase)
  }

  return open.includes(result.track) ? undefined : ROUTE_NOT_OPEN
}

// The same with the plan. A page shows it, and starting works it out again with the
// source and the workspace locked.
export async function whyNotStart(
  database: Reader,
  { project, details }: StartingFrom,
  each: ProjectResult,
  rules: LinkRules
): Promise<string | undefined> {
  const refused = await whyNotThis(database, project, each, rules)

  if (refused) {
    return refused
  }

  const [workspace] = await database
    .select()
    .from(workspaces)
    .where(eq(workspaces.id, details.workspaceId))

  return whyNoNewProject(database, workspace!, {
    track: each.result.track,
    sourceId: project.id,
  })
}
