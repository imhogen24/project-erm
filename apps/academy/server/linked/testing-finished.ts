import { and, eq, inArray } from "drizzle-orm"

import type { Database } from "@/db"
import {
  notifications,
  personProjectRoles,
  phaseSubmissions,
  projectPhases,
  toolRecords,
  type JsonObject,
} from "@/db/schema"
import type { Workbook } from "@/db/workbook-list"
import { tableOf } from "@/lib/gate"
import { FINISHED_MACHINES } from "@/lib/placed-machines"
import { routes } from "@/lib/project-routes"
import {
  CAPACITY_BASIS,
  CONSTRAINT_REPORT,
  MASTER_BOM,
  PRELIM_LAYOUT,
  SPACE_SLP,
  TAKT_AND_TOC,
  TEST_VS_SPEC,
  TIME_STUDY,
} from "@/lib/tool-id"
import { sampleMasterBomSaved } from "@/samples/parts"
import { layoutRecords } from "@/scripts/db/peeler-answers"
import { atKnust } from "@/scripts/db/seed-data"
import {
  factoryLayoutRecords,
  sampleTargetThroughput,
} from "@/scripts/db/seed-factory-layout"
import { capacityRecords } from "@/scripts/db/seed-process-phases"
import { fillScreens } from "@/scripts/db/seed-screens"
import { movePhase, openPhase } from "@/server/phases/change-phases"
import { approvePhase } from "@/server/phases/decide-phase"
import { readShownScreen } from "@/server/phases/shown-screen"
import { refused, type Team } from "@/server/phases/testing"
import { submitThesis } from "@/server/phases/testing-thesis"
import { acceptInvitation } from "@/server/projects/answer-invitation"
import { changeRoles } from "@/server/projects/change-people"
import { listMyInvitations } from "@/server/projects/my-invitations"
import { NOW } from "@/server/projects/testing"
import { unlockCleanCopy } from "@/server/workspaces/clean-copy"

import { readFinished } from "./read-finished"
import { createLinkedWorld } from "./testing"

const LAYOUT = "03F"

const LAST = "02G"

const TESTS = { toolId: TEST_VS_SPEC, name: "Test vs Spec & ECO" }

const writer = {
  name: "The leader",
  email: "leader@university.example",
  details: atKnust("student", "+233 20 000 0000"),
}

// The machine of the sheet's overall size: 820 x 660 x 910 mm.
const sizes = layoutRecords(writer).find(
  ({ toolId }) => toolId === PRELIM_LAYOUT
)!.values

// How the row of a machine on P6.1 is filled in.
export const PLACED: JsonObject = {
  sizeUsed: "Finished machine",
  zone: "ZN-02",
  count: 1,
}

export const KEPT_PLAN: JsonObject = { sizeUsed: "Planned size" }

// Approves the open phase of a project and opens the next, up to the last of these, without
// the answers in between.
export const passPhases = (
  database: Database,
  { projectId, by: actor }: { projectId: string; by: string },
  ...[first, ...rest]: [Workbook, ...Workbook[]]
) =>
  database.transaction(async (transaction) => {
    const by = { transaction, actor, projectId }
    let open = first

    for (const next of rest) {
      await movePhase(by, {
        workbook: open,
        from: "open",
        to: "approved",
        now: NOW,
      })
      await openPhase(by, { workbook: next, now: NOW })
      open = next
    }
  })

// A machine project with P1 to P6 approved, the size and the parts list of the sheet, and
// P7 waiting for the supervisor.
export async function putInLastReview(
  database: Database,
  { projectId, by }: { projectId: string; by: string }
): Promise<void> {
  for (const { workbook } of routes["AC-PD"].phases) {
    const isLast = workbook === LAST

    const now = {
      state: isLast ? ("in_review" as const) : ("approved" as const),
      approvedAt: isLast ? null : NOW,
    }

    await database
      .insert(projectPhases)
      .values({ projectId, workbook, openedAt: NOW, ...now })
      .onConflictDoUpdate({
        target: [projectPhases.projectId, projectPhases.workbook],
        set: now,
      })
  }

  await database.insert(toolRecords).values([
    { projectId, toolId: PRELIM_LAYOUT, state: "locked", payload: sizes },
    {
      projectId,
      toolId: MASTER_BOM,
      state: "locked",
      payload: sampleMasterBomSaved,
    },
  ])
  await database.transaction((transaction) =>
    unlockCleanCopy(transaction, projectId)
  )
  await database.insert(phaseSubmissions).values({
    projectId,
    workbook: LAST,
    submittedBy: by,
    submittedAt: NOW,
    checkResults: [],
    limitValues: {},
  })
  await submitThesis(database, {
    projectId,
    track: "AC-PD",
    workbook: LAST,
    by,
    at: NOW,
  })
}

// A process line whose layout is open and filled in, and the projects of its machines,
// which reach their final approval without the answers of every phase in between.
export function createFinishedWorld() {
  const world = createLinkedWorld()
  const { database, ctx, minutes } = world

  type Line = Pick<Team, "id" | "kwaku" | "esi" | "lecturer">

  const passTo = (
    team: Pick<Team, "id" | "lecturer">,
    ...phases: [Workbook, ...Workbook[]]
  ) =>
    passPhases(database, { projectId: team.id, by: team.lecturer }, ...phases)

  const fillLayout = async (team: Team) => {
    await fillScreens(
      database,
      {
        projectId: team.id,
        requestId: team.id,
        records: factoryLayoutRecords(writer),
      },
      async () => team.kwaku
    )
    await world.setLimit(
      team,
      sampleTargetThroughput.limit,
      sampleTargetThroughput.value
    )
  }

  // P5 is still open, so P6 has not opened.
  const beforeLayout = world.once(async () => {
    const team = await world.approvedLine()

    await changeRoles({
      ctx: ctx(team.kwaku),
      input: {
        projectId: team.id,
        personId: team.kwaku,
        roles: ["DE", "CA"],
      },
    })

    return team
  })

  const openLayout = world.once(async () => {
    const team = await beforeLayout()

    await passTo(team, "03E", LAYOUT)
    await fillLayout(team)

    return team
  })

  async function signLayout(team: Team) {
    await world.tickAll(team, team.kwaku, LAYOUT)
    await world.sign(team, team.kwaku, "PL", { workbook: LAYOUT })
    await world.sign(team, team.esi, "AN", { workbook: LAYOUT })
    await world.sign(team, team.kwaku, "CA", { workbook: LAYOUT })
  }

  async function submitLayout(team: Team, now = minutes(10)) {
    await signLayout(team)
    await world.submit(team, team.kwaku, now, LAYOUT)
  }

  const approveLayout = (team: Team, now = minutes(11)) =>
    world.approve(team, team.lecturer, { workbook: LAYOUT, now })

  const approvedLayout = world.once(async () => {
    const team = await openLayout()

    await submitLayout(team)
    await approveLayout(team)

    return team
  })

  // An existing line, whose P2.4 sends a machine to a product design project, and whose
  // layout is open and filled in.
  const existingLine = world.once(async (): Promise<Team> => {
    const who = await world.setUpPeople()

    const id = await world.start(who.kwaku, who.workspace, {
      title: "Cassava Line with a New Layout",
      output: "existing_process",
    })

    await changeRoles({
      ctx: ctx(who.kwaku),
      input: { projectId: id, personId: who.kwaku, roles: ["DE", "CA"] },
    })
    await world.join(id, who.kwaku, who.esi, ["AN"])
    await world.makeReady(id, who.kwaku, who.lecturer)

    const team = { ...who, id }

    await passTo(team, "03A", "03B")
    await fillScreens(
      database,
      { projectId: id, requestId: id, records: capacityRecords(writer) },
      async () => who.kwaku
    )
    await database
      .update(toolRecords)
      .set({ state: "locked" })
      .where(
        and(
          eq(toolRecords.projectId, id),
          inArray(toolRecords.toolId, [
            CAPACITY_BASIS,
            TIME_STUDY,
            TAKT_AND_TOC,
            CONSTRAINT_REPORT,
          ])
        )
      )
    await passTo(team, "03B", LAYOUT)
    await fillLayout(team)

    return team
  })

  // P6 of the machine was approved: although a test still failed, or with everything
  // passed.
  const passTests = (
    team: Line,
    machine: string,
    { isThesisOnly, now }: { isThesisOnly: boolean; now: Date }
  ) =>
    database.insert(phaseSubmissions).values({
      projectId: machine,
      workbook: "02F",
      submittedBy: team.kwaku,
      submittedAt: now,
      decision: "approved",
      decidedBy: team.lecturer,
      decidedAt: now,
      checkResults: [],
      limitValues: {},
      isThesisOnly,
      ...(isThesisOnly && {
        asksThesisOnly: true,
        thesisOnlyReason: "The semester ends.",
        result: "tests_failed" as const,
        resultFound: { found: "1 failed", screen: TESTS },
        failedTests: [
          {
            id: "TST-02",
            kind: "Performance" as const,
            screen: TESTS,
            name: "Peel residue",
            needed: "2",
            found: "4",
            why: "The drum is worn.",
            next: "Fit a new drum.",
          },
        ],
      }),
    })

  // The project of a machine with P1 to P6 approved and P7 waiting for the supervisor.
  // With `isThesisOnly` its P6 was approved although a test still failed, and with
  // `isTestedAgain` it was then opened again and fully passed.
  async function waitingMachine(
    team: Line,
    resultId = "EQ-02",
    { isThesisOnly = false, isTestedAgain = false } = {}
  ) {
    const id = await world.startOne(team, resultId)
    const lecturer = ctx(team.lecturer)

    for (const invitation of await listMyInvitations(lecturer)) {
      await acceptInvitation({
        ctx: lecturer,
        input: { invitationId: invitation.id },
        now: NOW,
      })
    }

    if (isThesisOnly) {
      await database.insert(projectPhases).values({
        projectId: id,
        workbook: "02F",
        state: "open",
        openedAt: NOW,
      })
      await passTests(team, id, { isThesisOnly, now: minutes(5) })

      if (isTestedAgain) {
        await passTests(team, id, { isThesisOnly: false, now: minutes(6) })
      }
    }

    await putInLastReview(database, { projectId: id, by: team.kwaku })

    return id
  }

  const finalApproval = async (
    team: Pick<Team, "lecturer">,
    machine: string,
    now = minutes(20)
  ) =>
    approvePhase({
      ctx: ctx(team.lecturer),
      input: {
        projectId: machine,
        workbook: LAST,
        submissionId: await world.waitingOf({ id: machine }, LAST),
      },
      now,
    })

  async function finishedMachine(
    team: Line,
    resultId?: string,
    now = minutes(20)
  ) {
    const id = await waitingMachine(team, resultId)

    await finalApproval(team, id, now)

    return id
  }

  // Puts P7 and P8 of the line in place and asks for its final approval. Returns what the
  // supervisor was told.
  async function lastPhaseApproval(team: Line) {
    const at = { projectId: team.id }

    for (const workbook of ["03G", "03H"] as const) {
      const state = workbook === "03H" ? "in_review" : "approved"

      await database
        .insert(projectPhases)
        .values({
          ...at,
          workbook,
          state,
          openedAt: NOW,
          approvedAt: state === "approved" ? NOW : null,
        })
        .onConflictDoUpdate({
          target: [projectPhases.projectId, projectPhases.workbook],
          set: { state, approvedAt: state === "approved" ? NOW : null },
        })
    }

    if (
      (await world.submissions(team)).every((row) => row.workbook !== "03H")
    ) {
      await database.transaction((transaction) =>
        unlockCleanCopy(transaction, team.id)
      )
      await database.insert(phaseSubmissions).values({
        ...at,
        workbook: "03H",
        submittedBy: team.kwaku,
        submittedAt: NOW,
        checkResults: [],
        limitValues: {},
      })
      await submitThesis(database, {
        ...at,
        track: "AC-PR-B",
        workbook: "03H",
        by: team.kwaku,
        at: NOW,
      })
    }

    return refused(
      world.approve(team, team.lecturer, {
        workbook: "03H",
        now: minutes(40),
      })
    )
  }

  const slp = async (team: Line, actor = team.kwaku) =>
    (await readShownScreen({
      ctx: ctx(actor),
      input: { projectId: team.id, toolId: SPACE_SLP },
    }))!

  // The rows of the finished machines on P6.1 as the screen shows them.
  const rowsOf = async (team: Line) =>
    tableOf((await slp(team)).values, FINISHED_MACHINES)

  // Fills in the rows of these machines on P6.1, as the page sends them.
  const place = (team: Line, rows: Record<string, JsonObject>) =>
    world.edit(team, team.kwaku, SPACE_SLP, (payload) => ({
      ...payload,
      [FINISHED_MACHINES]: Object.entries(rows).map(([machine, row]) => ({
        machine,
        ...row,
      })),
    }))

  const finishedPage = (
    team: Line,
    { actor = team.kwaku, resultId = "EQ-02" } = {}
  ) =>
    readFinished({
      ctx: ctx(actor),
      input: { projectId: team.id, resultId },
    })

  const stateIn = async (team: Line, resultId = "EQ-02") =>
    (await finishedPage(team, { resultId })).layoutState

  const layoutRequests = async (team: Line) =>
    (await world.requests(team)).filter(({ workbook }) => workbook === LAYOUT)

  // The lines of one kind in somebody's bell, about one project.
  const linesOf = async (
    personId: string,
    kind: (typeof notifications.$inferSelect)["kind"]
  ) => (await world.bellOf(personId)).filter((line) => line.kind === kind)

  const addAs = async (
    projectId: string,
    role: "Observer" | "Mentor" | "PL" | "DE"
  ) => {
    const personId = await world.addPerson(
      `The ${role}`,
      `${role}-${projectId.slice(0, 4)}@x.example`.toLowerCase(),
      role === "PL" || role === "DE" ? "student" : "lecturer"
    )

    await database
      .insert(personProjectRoles)
      .values({ personId, projectId, role })

    return personId
  }

  return {
    ...world,
    beforeLayout,
    openLayout,
    approvedLayout,
    signLayout,
    submitLayout,
    approveLayout,
    existingLine,
    waitingMachine,
    finalApproval,
    finishedMachine,
    lastPhaseApproval,
    slp,
    rowsOf,
    place,
    finishedPage,
    stateIn,
    layoutRequests,
    linesOf,
    addAs,
  }
}
