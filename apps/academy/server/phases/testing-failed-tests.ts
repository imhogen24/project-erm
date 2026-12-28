import type { JsonObject } from "@imhogen/engine/db/schema"
import { getApp } from "@imhogen/engine/app-definition"
import { defineTool } from "@imhogen/engine/tools/define-tool"
import { currentRecordId } from "@imhogen/engine/records/screen"
import { getTool, registerTool } from "@imhogen/engine/tools/registry"
import { and, eq, inArray } from "drizzle-orm"

import {
  personProjectRoles,
  phaseTestExplanations,
  projectCalendarDates,
  projectCalendars,
  projectPhases,
  type Role,
} from "@/db/schema"
import type { PhaseState } from "@/db/project-lists"
import type { Workbook } from "@/db/workbook-list"
import { tableOf, type Gate } from "@/lib/gate"
import { allGates, gateOf } from "@/lib/gates"
import type { SigningRole } from "@/lib/phase-signers"
import { routes } from "@/lib/project-routes"
import { BUILD_SAFETY, PROTO_KIT, TEST_VS_SPEC } from "@/lib/tool-id"
import { samplePartsDrawing } from "@/samples/parts"
import { sampleTests } from "@/samples/prototype"
import { fillProof } from "@/scripts/db/seed-proof"
import { calendarsOf } from "@/server/projects/calendar-rows"

import { approvePhase, openThesisOnly, sendBackPhase } from "./decide-phase"
import { explainTest } from "./explain-test"
import { readPhase } from "./read-phase"
import { signPhase, tickRelease } from "./sign-phase"
import { submitPhase } from "./submit-phase"
import { createReviewWorld, type Team } from "./testing"

export const TARGET = "2026-12-14"

// Nine in the morning of a day in Ghana, some minutes later.
export const on = (day: string, minutes = 0) =>
  new Date(Date.parse(`${day}T09:00:00Z`) + minutes * 60_000)

export const WHY = "The chute lip has no seal."

export const NEXT = "Add a food-grade gasket and repeat the 20-hour wash."

export const REASON = "The semester ends. Write it up."

// P6.3 with every test passed, but for those named here by their ID.
export const results = (changed: Record<string, string> = {}): JsonObject => ({
  ...sampleTests(changed),
  testPhotos: samplePartsDrawing,
})

// Stands in for the trials of 04G, until their own screen is built, beside the screens
// that are: one inspection and one trial.
const RIG = "S9"

export const rigGate: Gate = {
  checks: [
    {
      id: "R-1",
      check: "The rig was inspected",
      screen: RIG,
      limits: [],
      needed: () => "Pass",
      run: ({ records }) =>
        records[RIG]?.inspection === "Pass"
          ? { found: "Pass" }
          : { found: "Fail", problem: "Not inspected." },
    },
    {
      id: "R-2",
      check: "Every trial passed",
      screen: RIG,
      limits: [],
      mayStillFail: true,
      needed: () => "Pass",
      run: ({ records }) =>
        records[RIG]?.moisture === "Pass"
          ? { found: "Pass" }
          : { found: "Fail", problem: "The trial did not pass." },
    },
  ],
  releases: [{ id: "REL-04", deliverable: "Trial log", owner: "TE" }],
  signsFor: {},
  failedTests: ({ records }) =>
    records[RIG]?.moisture === "Fail"
      ? [
          {
            id: "TR-01",
            name: "Final moisture",
            kind: "Performance",
            needed: "<= 12%",
            found: "14%",
            screen: RIG,
          },
        ]
      : [],
}

export const rig = (moisture: string, inspection = "Pass"): JsonObject => ({
  inspection,
  moisture,
})

const verdict = (key: string, label: string) => ({
  key,
  label,
  type: "select" as const,
  options: ["Pass", "Fail"],
  required: true,
})

// Registers the rig's screen, with the rights every screen has.
function addRig() {
  allGates["04G"] = rigGate

  if (!getTool(RIG)) {
    registerTool(
      defineTool({
        id: RIG,
        name: "Test rig",
        workbook: "04G",
        tier: "both",
        fields: [
          verdict("inspection", "Inspection"),
          verdict("moisture", "Final moisture"),
        ],
      })
    )

    const { matrix } = getApp().access

    Object.assign(matrix, { [RIG]: matrix[TEST_VS_SPEC] })
  }
}

const phasesOfTests = {
  "02F": {
    track: "AC-PD",
    screen: TEST_VS_SPEC,
    roles: ["PL", "CA", "TE"],
    form: {},
  },
  "04G": {
    track: "AC-RD",
    screen: RIG,
    roles: ["PL", "DE", "TE"],
    form: { output: "research", researchFirst: "" },
  },
} as const

// Projects whose phase of the tests is open, with its target date on 14 Dec 2026. Kwaku
// leads, Esi is DE, and Abena AN, CA and TE.
export function createTestsWorld(workbook: "02F" | "04G" = "02F") {
  const world = createReviewWorld()
  const { database, ctx } = world
  const { track, screen, roles, form } = phasesOfTests[workbook]
  const { phases } = routes[track]
  const { number } = phases.find((phase) => phase.workbook === workbook)!

  if (workbook === "04G") {
    addRig()
  }

  // Any text, as an address may hold.
  const here: string = workbook

  let team: Team

  const at = () => ({ projectId: team.id, workbook })

  async function putPhase(of: Workbook, state: PhaseState, now = on(TARGET)) {
    const values = { state, openedAt: now, approvedAt: now }

    await database
      .insert(projectPhases)
      .values({ projectId: team.id, workbook: of, ...values })
      .onConflictDoUpdate({
        target: [projectPhases.projectId, projectPhases.workbook],
        set: values,
      })
  }

  // The target date in the calendar that is agreed, or another agreed or proposed one.
  async function setTarget(targetDate: string) {
    const { agreed } = await calendarsOf(database, team.id)

    await database
      .update(projectCalendarDates)
      .set({ targetDate })
      .where(
        and(
          eq(projectCalendarDates.calendarId, agreed!.id),
          eq(projectCalendarDates.phase, number)
        )
      )
  }

  // A new calendar with this target date, which waits, or replaces the agreed one.
  async function newCalendar(
    targetDate: string,
    status: "proposed" | "agreed"
  ) {
    const { agreed } = await calendarsOf(database, team.id)
    const { id, ...same } = agreed!

    if (status === "agreed") {
      await database
        .update(projectCalendars)
        .set({ status: "replaced" })
        .where(eq(projectCalendars.id, id))
    }

    const [made] = await database
      .insert(projectCalendars)
      .values({
        ...same,
        status,
        ...(status === "proposed" && { answeredBy: null, answeredAt: null }),
      })
      .returning()

    await database
      .insert(projectCalendarDates)
      .values({ calendarId: made!.id, phase: number, targetDate })
  }

  const opened = world.once(async () => {
    const who = await world.setUp()

    await world.setWorkspace(who.workspace, { plan: "capstone_pro" })

    const id = await world.start(who.kwaku, who.workspace, form)

    team = { ...who, id }
    await world.join(id, who.kwaku, who.esi, ["DE"])
    await world.join(id, who.kwaku, who.abena, ["AN", "CA", "TE"])
    await world.makeReady(id, who.kwaku, who.lecturer)

    for (const phase of phases) {
      if (phase.number < number) {
        await putPhase(phase.workbook, "approved", on("2026-12-01"))
      }
    }

    await database
      .insert(projectPhases)
      .values({ ...at(), openedAt: on("2026-12-02") })
    await setTarget(TARGET)

    if (workbook === "02F") {
      await world.putPartsList(team)
      await world.putSpecifications(team)
      await world.fillPrototype(team)
    }

    if (workbook === "04G") {
      await fillProof({
        database,
        projectId: team.id,
        save: (toolId, values) => world.save(team, team.kwaku, toolId, values),
      })
    }

    await world.quiet()

    return team
  })

  async function begin(): Promise<Team> {
    team = await opened()

    return team
  }

  // Saves these answers over those that are there. Each test and each change order keeps
  // the ID it was given, as on the page.
  const fill = async (values: JsonObject) =>
    (await currentRecordId(database, team.id, screen))
      ? world.edit(team, team.kwaku, screen, (payload) => ({
          ...values,
          ...Object.fromEntries(
            ["tests", "changeOrders"].flatMap((table) =>
              values[table] === undefined
                ? []
                : [
                    [
                      table,
                      tableOf(values, table).map((row, index) => ({
                        ...row,
                        id: tableOf(payload, table)[index]?.id ?? "",
                      })),
                    ],
                  ]
            )
          ),
        }))
      : world.save(team, team.kwaku, screen, values)

  async function tickAll(isChecked = true) {
    for (const { id: item } of gateOf(workbook).releases) {
      await tickRelease({
        ctx: ctx(team.kwaku),
        input: { ...at(), item, isChecked },
      })
    }
  }

  const explain = (
    testId = "TST-06",
    { actor = team.kwaku, why = WHY, next = NEXT, of = here } = {}
  ) =>
    explainTest({
      ctx: ctx(actor),
      input: { projectId: team.id, workbook: of, testId, why, next },
      now: on(TARGET),
    })

  const page = (
    of: Workbook = workbook,
    { actor = team.kwaku, now = on(TARGET) } = {}
  ) =>
    readPhase({
      ctx: ctx(actor),
      input: { projectId: team.id, workbook: of },
      now,
    })

  async function signAs(role: SigningRole, now = on(TARGET)) {
    const actor =
      role === "PL" ? team.kwaku : role === "DE" ? team.esi : team.abena

    const { version } = await page(workbook, { actor, now })

    await signPhase({
      ctx: ctx(actor),
      input: { ...at(), role, version, comment: "" },
      now,
    })
  }

  async function signEach(now = on(TARGET)) {
    for (const role of roles) {
      await signAs(role, now)
    }
  }

  const ask = (now = on(TARGET), { actor = team.kwaku, of = here } = {}) =>
    submitPhase({
      ctx: ctx(actor),
      input: { projectId: team.id, workbook: of, asksThesisOnly: true },
      now,
    })

  const submitFull = (now = on(TARGET), of: string = workbook) =>
    submitPhase({
      ctx: ctx(team.kwaku),
      input: { projectId: team.id, workbook: of },
      now,
    })

  // The result of a safety check of the build, such as FIT-02, or the status of a build
  // step or a deviation.
  const judge = (id: string, answer: string) => {
    const [toolId, table, column] = id.startsWith("TRV-")
      ? [PROTO_KIT, "steps", "status"]
      : id.startsWith("DEV-")
        ? [BUILD_SAFETY, "deviations", "status"]
        : [BUILD_SAFETY, "checks", "result"]

    return world.edit(team, team.kwaku, toolId, (payload) => ({
      ...payload,
      [table]: tableOf(payload, table).map((row) =>
        row.id === id ? { ...row, [column]: answer } : row
      ),
    }))
  }

  // The sheet's sample, signed by nobody.
  async function prepare(values: JsonObject, testIds = ["TST-06"]) {
    await fill(values)
    await tickAll()

    for (const testId of testIds) {
      await explain(testId)
    }
  }

  const decided = async (submissionId?: string) => ({
    ...at(),
    submissionId: submissionId ?? (await world.waitingOf(team, workbook)),
  })

  const pass = async (
    now = on(TARGET, 10),
    { actor = team.lecturer, reason = REASON, submissionId = "" } = {}
  ) =>
    openThesisOnly({
      ctx: ctx(actor),
      input: {
        ...(await decided(submissionId || undefined)),
        usedUp: [],
        reason,
      },
      now,
    })

  const approveFull = async (
    now = on(TARGET, 10),
    { actor = team.lecturer } = {}
  ) => approvePhase({ ctx: ctx(actor), input: await decided(), now })

  const sendBack = async (now = on(TARGET, 10)) =>
    sendBackPhase({
      ctx: ctx(team.lecturer),
      input: { ...(await decided()), reason: "Wash it again." },
      now,
    })

  // Opens the approved phase for a change.
  async function reopen(minutes: number) {
    await world.ask(team, team.kwaku, {
      workbook,
      screens: [screen],
      now: on(TARGET, minutes),
    })
    await world.reopen(team, team.lecturer, on(TARGET, minutes + 1))
  }

  const explanations = () =>
    database
      .select()
      .from(phaseTestExplanations)
      .where(eq(phaseTestExplanations.projectId, team.id))
      .orderBy(phaseTestExplanations.testId)

  async function addPersonAs(role: Role) {
    const personId = await world.addPerson(
      role,
      `${role}@x.example`.toLowerCase()
    )

    await database
      .insert(personProjectRoles)
      .values({ personId, projectId: team.id, role })

    return personId
  }

  const statesNow = async (of: Workbook[]) =>
    Object.fromEntries(
      (
        await database
          .select()
          .from(projectPhases)
          .where(
            and(
              eq(projectPhases.projectId, team.id),
              inArray(projectPhases.workbook, of)
            )
          )
      ).map((phase) => [phase.workbook, phase.state])
    )

  return {
    ...world,
    begin,
    putPhase,
    setTarget,
    newCalendar,
    fill,
    judge,
    tickAll,
    explain,
    page,
    signAs,
    signEach,
    askPass: ask,
    submitFull,
    prepare,
    pass,
    approveFull,
    sendItBack: sendBack,
    reopenAt: reopen,
    explanations,
    addPersonAs,
    statesNow,
  }
}
