import type { ActionContext } from "@imhogen/engine/context"
import { rolesOn, type Reader } from "@imhogen/engine/permissions"
import { eq } from "drizzle-orm"

import { projects, type ServiceTrack } from "@/db/schema"
import type { LinkedRow, PaidDesignShown } from "@/lib/linked-rows"
import type { ProjectForm } from "@/lib/project-fields"
import { designOutputs } from "@/lib/project-routes"
import { hasLinkedPage } from "@/lib/results"
import type { Role } from "@/lib/role-names"
import { designPaidBy } from "@/server/closing-fee/paid-design"
import { readsOf } from "@/server/closing-fee/read-closing-fee"
import { projectNotFound } from "@/server/projects/project-errors"
import { isStudentRole, studentsOn } from "@/server/projects/project-people"
import { groupShown } from "@/server/projects/team-group"
import { openProject, type OpenedProject } from "@/server/projects/with-project"

import { supervisorToCarry } from "./carry-supervisor"
import { sendsMachinesTo } from "./finished-machines"
import { noLongerAResult, ROUTE_NOT_OPEN } from "./linked-errors"
import { linkRules, type LinkRules } from "./link-rules"
import { resultsOfProject } from "./project-results"
import { whyNotStart } from "./why-not-start"

export type LinkedView = {
  rows: LinkedRow[]
  // How many have a project, under way or finished.
  started: number
  // Why nothing can start, when that is the same for every result that waits.
  whyNone?: string
  // For a research project that has paid for one linked design, and only for the students
  // and the confirmed supervisor.
  paidDesign?: PaidDesignShown
}

type Input = {
  ctx: ActionContext
  input: { projectId: string }
  rules?: LinkRules
}

// Whether a finished project sent its machine's size and parts back to a source on this
// route, or why not. Nothing for any other route.
async function sentBackBy(
  database: Reader,
  source: ServiceTrack,
  projectId: string,
  rules: LinkRules
): Promise<LinkedRow["sentBack"]> {
  const [made] = await database
    .select()
    .from(projects)
    .where(eq(projects.id, projectId))

  return made && sendsMachinesTo(source, made.serviceTrack)
    ? { refused: await rules.whyNotLinked(database, made) }
    : undefined
}

// An observer and a mentor hear nothing of the fee.
async function paidDesignFor(
  { database, actor }: ActionContext,
  opened: OpenedProject
): Promise<PaidDesignShown | undefined> {
  if ((await readsOf(database, actor, opened)) !== "everything") {
    return undefined
  }

  const paid = await designPaidBy(database, opened.project)

  if (!paid?.usedBy) {
    return paid && {}
  }

  const { projectId, code } = paid.usedBy
  const mayOpen = (await rolesOn(database, actor, projectId)).length > 0

  return { usedBy: { code, ...(mayOpen && { projectId }) } }
}

// The results of a project for whoever is on it. A project whose route gives none has
// no such page.
export async function readLinked({
  ctx,
  input,
  rules = linkRules,
}: Input): Promise<LinkedView> {
  const opened = await openProject({ ctx, input })
  const { database, actor } = ctx

  if (!hasLinkedPage(opened.project.serviceTrack, rules.resultsIn)) {
    throw projectNotFound()
  }

  const results = await resultsOfProject(
    database,
    opened.project,
    rules.resultsIn
  )

  const read = await Promise.all(
    results.map(async (each) => {
      const isWaiting = each.status === "waiting"

      return {
        each,
        isWaiting,
        refused: isWaiting
          ? await whyNotStart(database, opened, each, rules)
          : undefined,
        mayOpen:
          each.linked !== undefined &&
          (await rolesOn(database, actor, each.linked.projectId)).length > 0,
        sentBack:
          each.status === "finished" && each.linked
            ? await sentBackBy(
                database,
                opened.project.serviceTrack,
                each.linked.projectId,
                rules
              )
            : undefined,
      }
    })
  )

  const reasons = new Set(
    read.flatMap(({ isWaiting, refused }) => (isWaiting ? [refused] : []))
  )

  const [only] = reasons

  // A route that is not open yet says so in its own row.
  const whyNone =
    reasons.size === 1 && only !== ROUTE_NOT_OPEN ? only : undefined

  return {
    rows: read.map(({ each, isWaiting, refused, mayOpen, sentBack }) => ({
      ...each,
      mayOpen,
      ...(sentBack && { sentBack }),
      ...(opened.isLeader && isWaiting && { start: { refused } }),
    })),
    started: read.filter(({ isWaiting }) => !isWaiting).length,
    whyNone,
    paidDesign: await paidDesignFor(ctx, opened),
  }
}

export type StartView =
  // Why it cannot start now, in the place of the form.
  | { refused: string }
  | {
      refused?: undefined
      startsAs: ProjectForm
      students: { id: string; name: string; roles: Role[]; isLeader: boolean }[]
      // The one who is invited too, or nobody yet.
      supervisor?: string
    }

// The project form for one result, with what it starts as. Only the leader opens it.
export async function readStart({
  ctx,
  input: { projectId, resultId },
  rules = linkRules,
}: Omit<Input, "input"> & {
  input: { projectId: string; resultId: string }
}): Promise<StartView> {
  const opened = await openProject({ ctx, input: { projectId } })
  const { database } = ctx
  const { project, details, isLeader } = opened

  if (!isLeader || !hasLinkedPage(project.serviceTrack, rules.resultsIn)) {
    throw projectNotFound()
  }

  const found = (
    await resultsOfProject(database, project, rules.resultsIn)
  ).find(({ result }) => result.id === resultId)

  if (!found) {
    return { refused: noLongerAResult(resultId) }
  }

  const refused = await whyNotStart(database, opened, found, rules)

  if (refused) {
    return { refused }
  }

  const { result } = found
  const team = await studentsOn(database, projectId)

  const students = await Promise.all(
    team.map(async ({ id, name }) => {
      const roles = (await rolesOn(database, id, projectId)).filter(
        isStudentRole
      )

      return { id, name, roles, isLeader: roles.includes("PL") }
    })
  )

  return {
    startsAs: {
      title: result.name,
      problemStatement: result.problemStatement,
      academicLevel: details.academicLevel,
      // The new project has dates of its own.
      defenceDate: "",
      durationWeeks: "",
      output: designOutputs[result.track],
      researchFirst: "no",
      teamKind: details.teamKind,
      group: await groupShown(database, details),
    },
    // The leader first, as on the Team page.
    students: students.toSorted(
      (one, other) => Number(other.isLeader) - Number(one.isLeader)
    ),
    supervisor: (await supervisorToCarry(database, projectId))?.request
      .supervisorName,
  }
}
