import type { ActionContext } from "@imhogen/engine/context"
import { rolesOn } from "@imhogen/engine/permissions"
import { eq } from "drizzle-orm"

import { projectLinks, workspaces } from "@/db/schema"
import { toStore } from "@/lib/carried-result"
import type { ProjectForm } from "@/lib/project-fields"
import { projectPath } from "@/lib/project-paths"
import { roleNames } from "@/lib/role-names"
import { sendQueued } from "@/server/email/queued-email"
import { createProjectIn } from "@/server/projects/create-project"
import {
  isStudentRole,
  setRolesOn,
  studentsOn,
} from "@/server/projects/project-people"
import { groupShown } from "@/server/projects/team-group"
import { tellPeople } from "@/server/projects/tell-people"
import {
  changeProject,
  mayStartLinked,
  type InProject,
} from "@/server/projects/with-project"
import { addWorkspaceMember } from "@/server/workspaces/add-workspace-member"
import { limitProblem } from "@/server/workspaces/check-limit"

import { carrySupervisor } from "./carry-supervisor"
import {
  noLongerAResult,
  notStartable,
  teamChanged,
  wrongStudents,
} from "./linked-errors"
import { linkRules, type LinkRules } from "./link-rules"
import { resultsOfProject } from "./project-results"
import { whyNotThis } from "./why-not-start"

export type StartLinked = {
  projectId: string
  resultId: string
  form: ProjectForm
  // The ids of the students who join. The leader always does.
  students: string[]
}

// The result as the approved work has it now, never as a page sent it.
async function resultToStart(
  { transaction, project }: InProject,
  resultId: string,
  rules: LinkRules
) {
  const found = (
    await resultsOfProject(transaction, project, rules.resultsIn)
  ).find(({ result }) => result.id === resultId)

  if (!found) {
    throw notStartable(noLongerAResult(resultId))
  }

  const refused = await whyNotThis(transaction, project, found, rules)

  if (refused) {
    throw notStartable(refused)
  }

  return found
}

// The students who join, with the roles they hold on the source: only those who are on
// it now.
async function whoJoins(
  { transaction, actor, project }: InProject,
  ticked: readonly string[]
) {
  const team = await studentsOn(transaction, project.id)

  if (ticked.some((id) => !team.some((student) => student.id === id))) {
    throw teamChanged()
  }

  const joining = team.filter(({ id }) => id === actor || ticked.includes(id))

  return Promise.all(
    joining.map(async (person) => ({
      person,
      roles: (await rolesOn(transaction, person.id, project.id)).filter(
        isStudentRole
      ),
    }))
  )
}

// Refuses more students than the plan allows in a team. The workspace is locked.
async function assertRoomForTeam(
  { transaction, details }: InProject,
  students: number
) {
  const [workspace] = await transaction
    .select()
    .from(workspaces)
    .where(eq(workspaces.id, details.workspaceId))

  const problem = limitProblem({
    workspace: workspace!,
    limit: "studentsInTeam",
    inUse: students - 1,
  })

  if (students > 1 && problem) {
    throw wrongStudents("LIMIT_EXCEEDED", problem)
  }
}

// Starts a project from one result of this project's approved work, in one
// transaction: the project, its students, its supervisor's invitation and the link are
// saved together or not at all. Only the leader, who leads the new one too.
export async function startLinked({
  ctx,
  input: { projectId, resultId, form, students },
  now = new Date(),
  rules = linkRules,
}: {
  ctx: ActionContext
  input: StartLinked
  now?: Date
  rules?: LinkRules
}): Promise<{ projectId: string }> {
  const { made, emails } = await changeProject(
    { ctx, projectId, leaderOnly: true, allows: mayStartLinked },
    async (source) => {
      const { transaction, actor, details, project } = source

      const { result, phase, version } = await resultToStart(
        source,
        resultId,
        rules
      )

      const joining = await whoJoins(source, students)

      // Whoever is in the workspace is held before its own row, as when a project is
      // created, and always in the same order, so two changes never wait for each other.
      for (const { person } of joining.toSorted((one, other) =>
        one.person.id < other.person.id ? -1 : 1
      )) {
        await addWorkspaceMember({
          ctx: { database: transaction, actor },
          input: { workspaceId: details.workspaceId, personId: person.id },
        })
      }

      const keepsGroup =
        form.teamKind === details.teamKind &&
        form.group === (await groupShown(transaction, details))

      const { project: made, details: madeDetails } = await createProjectIn({
        ctx: { transaction, actor },
        input: { workspaceId: details.workspaceId, form },
        now,
        open: rules.open,
        linked: {
          track: result.track,
          sourceId: project.id,
          keptGroup: keepsGroup
            ? { groupId: details.groupId, groupName: details.groupName }
            : undefined,
        },
      })

      await assertRoomForTeam(source, joining.length)

      const inside = { transaction, actor, project: made }

      for (const { person, roles } of joining) {
        await setRolesOn(transaction, {
          actor,
          person,
          projectId: made.id,
          roles,
        })
        await tellPeople(
          { transaction, actor, projectId: made.id },
          {
            to: [person],
            kind: "added_to_project",
            title: `You were added to ${made.name}`,
            text: roles.map((role) => roleNames[role]).join(", "),
            path: projectPath(made.id),
          }
        )
      }

      const emails = await carrySupervisor(inside, {
        source: details,
        made: madeDetails,
        now,
      })

      await transaction.insert(projectLinks).values({
        projectId: made.id,
        sourceProjectId: project.id,
        workbook: phase.workbook,
        version,
        resultId: result.id,
        carried: toStore(result),
        startedBy: actor,
        startedAt: now,
      })

      return { made, emails }
    }
  )

  await sendQueued(ctx, emails)

  return { projectId: made.id }
}
