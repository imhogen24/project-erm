import type { Transaction } from "@imhogen/engine/audit"
import type { ActionContext } from "@imhogen/engine/context"
import { getProjectOverview } from "@imhogen/engine/projects/projects"
import { listTools } from "@imhogen/engine/tools/registry"

import { studentRoles } from "@/db/schema"
import { leadersOf } from "@/lib/leading-roles"
import { isSkipped } from "@/lib/phase-road"
import {
  isPhaseWorkbook,
  phaseSigners,
  type SigningRole,
} from "@/lib/phase-signers"
import type { ShownPhaseState } from "@/lib/phase-state"
import { dayOf } from "@/lib/project-calendar"
import { minutesPath, phasePath, toolPath } from "@/lib/project-paths"
import { phaseTitle, routes, type Phase } from "@/lib/project-routes"
import {
  isLate,
  isOpenPhase,
  screenProgress,
  signOffProgress,
  sortWork,
  taskProgress,
  type WorkRow,
  type WorkState,
} from "@/lib/project-work"
import { placedChapters } from "@/lib/thesis"
import { toolTitle } from "@/lib/tool-id"
import { semesterOf, type Semester } from "@/lib/work-cycles"
import { finishedItems } from "@/server/minutes/finished-items"
import { approvalsInForce } from "@/server/phases/approvals"
import { phaseStatesOf } from "@/server/phases/phase-states"
import { workOf } from "@/server/phases/phase-work"
import { phasesOf } from "@/server/phases/read-phases"
import { calendarsOf, datesOf } from "@/server/projects/calendar-rows"
import {
  isActive,
  openProject,
  type OpenedProject,
} from "@/server/projects/with-project"

export type ProjectWork = {
  // By due date (sortWork).
  rows: WorkRow[]
  // From the start of the agreed calendar to its last target date. None without one.
  semester?: Semester
  // The day it was read, in UTC.
  today: string
  // Whether the choice of Mine is there: for students and the supervisor.
  mayHaveWork: boolean
}

type Of = Pick<OpenedProject, "project" | "roles"> & {
  actor: string
  today: string
}

// The screens and the sign-off of each phase of the route, in its order. A phase that
// has not opened says nothing of a draft an earlier route left there.
async function phaseWorkRows(
  transaction: Transaction,
  { project, roles, actor, today }: Of,
  targets: ReadonlyMap<number, string>
): Promise<WorkRow[]> {
  const { id: projectId, serviceTrack: track } = project
  const { phases } = routes[track]

  const { tools } = await getProjectOverview(
    transaction,
    actor,
    projectId,
    listTools()
  )

  const opened = await phasesOf(transaction, projectId)
  const approvals = await approvalsInForce(transaction, [projectId])
  const states = await phaseStatesOf(transaction, [projectId])
  const road = { track, phases: opened, approvals }

  const leftOut = new Set(
    placedChapters(road).flatMap((chapter) =>
      chapter.leftOut === undefined ? [] : [chapter.toolId]
    )
  )

  const stateOf = ({ workbook }: Phase): ShownPhaseState =>
    states.find((each) => each.workbook === workbook)?.state ??
    (isSkipped(road, workbook) ? "skipped" : "not_open")

  const isStudent = studentRoles.some((role) => roles.includes(role))

  const holdsOne = (of: readonly SigningRole[]) =>
    of.some((role) => roles.includes(role))

  const rows: WorkRow[] = []

  for (const phase of phases) {
    const { workbook, number, gate } = phase

    if (!isPhaseWorkbook(workbook)) {
      continue
    }

    const state = stateOf(phase)
    const due = targets.get(number)

    // What is missing is only worked out for the phases that are open.
    const work = isOpenPhase(state)
      ? await workOf(transaction, { projectId, track, workbook })
      : undefined

    const late = {
      today,
      isActive: isActive(project),
      // It was approved before, so it is open for a change, sent back or not.
      metItsDate: approvals.some((each) => each.workbook === workbook),
    }

    const shared = {
      phase: { workbook, number, gate, title: phaseTitle(phase), state },
      due,
    }

    // As on the phase's page and in the menu: also one that was put away had opened.
    const hasOpened = opened.some((each) => each.workbook === workbook)
    const ofPhase: WorkState = { of: "phase", state }

    const screens = tools.filter(
      (tool) => tool.workbook === workbook && !leftOut.has(tool.toolId)
    )

    for (const { toolId, name, state: saved } of screens) {
      const leaders = leadersOf(workbook, toolId)
      const judged = work?.screens.find((screen) => screen.toolId === toolId)

      const missing = judged && { state: judged.state, wrong: judged.wrong }
      const progress = screenProgress(state, missing)

      rows.push({
        ...shared,
        key: toolId,
        kind: "screen",
        name: toolTitle({ toolId, name }),
        path: hasOpened ? toolPath(projectId, toolId) : undefined,
        who: leaders.join(", ") || "-",
        isMine: leaders.length === 0 ? isStudent : holdsOne(leaders),
        state:
          progress === "neither" ? ofPhase : { of: "screen", state: saved },
        progress,
        missing,
        isLate: isLate({ progress, due }, late),
      })
    }

    const signers = phaseSigners[workbook]
    const progress = signOffProgress(state)

    rows.push({
      ...shared,
      key: gate,
      kind: "signOff",
      name: `${gate} Check, sign and submit`,
      path: phasePath(projectId, workbook),
      who: signers.map((anyOf) => anyOf.join(" or ")).join(", "),
      isMine: signers.some(holdsOne),
      state: ofPhase,
      progress,
      isLate: isLate({ progress, due }, late),
    })
  }

  return rows
}

// The tasks and parked topics of finished minutes.
async function taskRows(
  transaction: Transaction,
  { project, actor, today }: Of,
  phases: ReadonlyMap<string, WorkRow["phase"]>
): Promise<WorkRow[]> {
  const items = await finishedItems(transaction, project.id)

  return items.flatMap((item): WorkRow[] => {
    // A decision is settled as it is made.
    if (item.kind === "decision" || item.status === null) {
      return []
    }

    const progress = taskProgress(item.status)
    const due = item.date ?? undefined

    return [
      {
        key: `${item.minutes.id} ${item.id}`,
        kind: "task",
        name: item.statement,
        path: minutesPath(project.id, item.minutes.id),
        task: { id: item.id, minutes: item.minutes.title },
        phase: item.minutes.workbook
          ? phases.get(item.minutes.workbook)
          : undefined,
        who: item.personName ?? "-",
        isMine: item.personId === actor,
        state: { of: "task", status: item.status },
        progress,
        due,
        isLate: isLate(
          { progress, due },
          { today, isActive: isActive(project) }
        ),
      },
    ]
  })
}

// All the work of a project for anyone on it: its screens, the sign-off of each phase
// and the tasks of its finished minutes, worked out afresh and read at one moment.
// Nothing is stored. While new dates are only proposed, the agreed ones count.
export async function readProjectWork({
  ctx: { database, actor },
  input: { projectId },
  now = new Date(),
}: {
  ctx: ActionContext
  input: { projectId: string }
  now?: Date
}): Promise<ProjectWork> {
  return database.transaction(
    async (transaction) => {
      const { project, roles } = await openProject({
        ctx: { database: transaction, actor },
        input: { projectId },
      })

      const { agreed } = await calendarsOf(transaction, projectId)

      const targets = agreed
        ? await datesOf(transaction, agreed.id)
        : new Map<number, string>()

      const today = dayOf(now)
      const of = { project, roles, actor, today }
      const ofPhases = await phaseWorkRows(transaction, of, targets)

      const phases = new Map(
        ofPhases.flatMap(({ phase }) =>
          phase ? [[phase.workbook, phase] as const] : []
        )
      )

      const tasks = await taskRows(transaction, of, phases)

      return {
        rows: sortWork([...ofPhases, ...tasks]),
        semester: semesterOf(
          agreed?.startDate,
          routes[project.serviceTrack].phases.map(({ number }) => ({
            target: targets.get(number) ?? "",
          }))
        ),
        today,
        mayHaveWork: roles.some(
          (role) =>
            role === "SUP" || studentRoles.some((student) => student === role)
        ),
      }
    },
    { isolationLevel: "repeatable read", accessMode: "read only" }
  )
}
