import type { Transaction } from "@imhogen/engine/audit"
import { eq } from "drizzle-orm"

import { projects } from "@/db/schema"
import {
  changeRequestFor,
  machineTitle,
  rowOnLayout,
  type FinishedMachine,
} from "@/lib/finished-machine"
import { changeRefusal } from "@/lib/phase-changes"
import { AFFECTED_IDS_LENGTH, CHANGES_LENGTH } from "@/lib/phase-fields"
import { finishedMachinePath } from "@/lib/project-paths"
import { SPACE_SLP } from "@/lib/tool-id"
import type { QueuedEmail } from "@/server/email/queued-email"
import { askForChangeIn } from "@/server/phases/ask-change"
import { changeFacts } from "@/server/phases/read-changes"
import { studentsOn, supervisorOn } from "@/server/projects/project-people"
import { tellPeople } from "@/server/projects/tell-people"
import {
  isActive,
  type InChange,
  type Project,
} from "@/server/projects/with-project"

import { finishedMachinesOf, sendsMachinesTo } from "./finished-machines"
import { LAYOUT, layoutWorkOf } from "./layout-work"
import { sourceIdOf } from "./links"

// Asks to change the approved layout of a process project for those of these machines that
// have no row in it, in one request, and with `tells` says in the bell that they are
// finished. It never refuses: whatever a request would be refused for is only told. The
// caller holds the process project. Returns the emails to send once this is saved.
async function sendMachines(
  { transaction, actor }: { transaction: Transaction; actor: string },
  {
    source,
    machines,
    tells,
    now,
  }: {
    source: Project
    machines: readonly FinishedMachine[]
    tells: boolean
    now: Date
  }
): Promise<QueuedEmail[]> {
  const layout = await layoutWorkOf(transaction, source.id)

  const missing =
    layout.phase?.state === "approved"
      ? machines.filter(({ id, isGone }) => !isGone && !rowOnLayout(layout, id))
      : []

  const asks =
    missing.length > 0 &&
    changeRefusal(await changeFacts(transaction, source), LAYOUT) === undefined

  if (tells) {
    const supervisor = await supervisorOn(transaction, source.id)

    // The request has a line of its own for the supervisor.
    const to = [
      ...(await studentsOn(transaction, source.id)),
      ...(supervisor && !asks ? [supervisor] : []),
    ]

    for (const machine of machines) {
      await tellPeople(
        { transaction, actor, projectId: source.id },
        {
          to,
          kind: "machine_finished",
          title: `${machineTitle(machine)} is finished`,
          text: source.name,
          path: finishedMachinePath(source.id, machine.id),
        }
      )
    }
  }

  if (!asks) {
    return []
  }

  const { title, ...request } = changeRequestFor(missing, {
    project: source.name,
    mostText: CHANGES_LENGTH,
    mostIds: AFFECTED_IDS_LENGTH,
  })

  return askForChangeIn({
    ctx: { transaction, actor },
    input: {
      projectId: source.id,
      workbook: LAYOUT,
      screens: [SPACE_SLP],
      ...request,
    },
    title,
    now,
  })
}

// What the final approval of a machine sends back to the process project it was started
// from. Call it once the project is completed, in the same transaction, which has held
// the process project from the start (changeProject). Nothing for any other project, a
// thesis-only pass, or a process project that is not under way.
export async function sendFinishedMachine(
  { transaction, actor, project }: InChange,
  { now }: { now: Date }
): Promise<QueuedEmail[]> {
  const sourceId = await sourceIdOf(transaction, project.id)

  if (sourceId === undefined) {
    return []
  }

  // Not what the link carried: a project that sends nothing back never needs it.
  const [source] = await transaction
    .select()
    .from(projects)
    .where(eq(projects.id, sourceId))

  if (
    !source ||
    !isActive(source) ||
    !sendsMachinesTo(source.serviceTrack, project.serviceTrack)
  ) {
    return []
  }

  const machines = (await finishedMachinesOf(transaction, source)).filter(
    (machine) => machine.project.id === project.id
  )

  return machines.length === 0
    ? []
    : sendMachines(
        { transaction, actor },
        { source, machines, tells: true, now }
      )
}

// The same once the layout is approved, for the machines that finished after it was
// submitted, at `since`, and so have no row in it. Everyone was told of them then. One
// that finished before had its row, or was not in the plan then, and is not asked about.
export async function askForLateMachines(
  { transaction, actor, project }: InChange,
  { since, now }: { since: Date; now: Date }
): Promise<QueuedEmail[]> {
  const machines = (await finishedMachinesOf(transaction, project)).filter(
    ({ finishedAt }) => finishedAt !== undefined && finishedAt >= since
  )

  return machines.length === 0
    ? []
    : sendMachines(
        { transaction, actor },
        { source: project, machines, tells: false, now }
      )
}
