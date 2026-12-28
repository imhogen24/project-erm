import type { JsonObject } from "@imhogen/engine/db/schema"
import { withoutInherited } from "@imhogen/engine/records/inherited"
import { withoutLastNumbers } from "@imhogen/engine/records/kept-ids"
import { currentRecordId } from "@imhogen/engine/records/screen"
import { and, asc, eq } from "drizzle-orm"
import { expect } from "vitest"
import { z } from "zod"

import {
  personProjectRoles,
  phaseChangeRequests,
  phaseMarks,
  phaseSignatures,
  phaseSubmissions,
  projectPhases,
  serviceTracks,
  toolRecords,
  type ServiceTrack,
} from "@/db/schema"
import type { Workbook } from "@/db/workbook-list"
import type { ProjectForm } from "@/lib/project-fields"
import type { RequestChangeFields } from "@/lib/phase-fields"
import type { SigningRole } from "@/lib/phase-signers"
import { gateOf } from "@/lib/gates"
import { changeLimit } from "@/server/limits/change-limit"
import { changeForm } from "@/server/projects/change-form"
import { createWorld, FORM, NOW, type People } from "@/server/projects/testing"
import { seededScreens, settledNextScreens } from "@/scripts/db/seed-data"
import { fillScreens } from "@/scripts/db/seed-screens"
import {
  CYCLE_PLAN,
  DESIGN_BRIEF,
  FEA_RESULTS,
  MASTER_BOM,
  MASTER_SPEC,
  TRANSFORMATION,
} from "@/lib/tool-id"
import {
  sampleFeaHotspotsPayload,
  sampleMasterBom,
  sampleMasterBomSaved,
  samplePartsPhase,
} from "@/samples/parts"
import { samplePrototypePhase, sampleTestedSpec } from "@/samples/prototype"

import { askForChange, withdrawChange } from "./ask-change"
import { approveChange, rejectChange } from "./decide-change"
import { agreeMark, answerMark, askMarkAgain } from "./decide-mark"
import { approvePhase, sendBackPhase } from "./decide-phase"
import { putVersionBack } from "./put-back"
import { readPhase } from "./read-phase"
import { saveScreen } from "./save-screen"
import { signPhase, tickRelease } from "./sign-phase"
import { submitPhase } from "./submit-phase"

const valuesOf = (toolId: string): JsonObject =>
  seededScreens[0]!.records.find((record) => record.toolId === toolId)!.values

export const BRIEF = valuesOf(DESIGN_BRIEF)

// The sheet's 18 parts and 3 simulation changes: GHS 4,125 and 57.6 kg.
export const MASTER_BOM_SAMPLE = sampleMasterBom

const rowsOf = z.array(z.record(z.string(), z.json()))

const sheetParts = rowsOf.parse(MASTER_BOM_SAMPLE.parts)

// The same parts with one more that costs `extra`.
export const partsWith = (extra: number): JsonObject => ({
  parts: [
    ...sheetParts,
    {
      partNumber: "COTS-BLT-SPARE",
      name: "Spare belt",
      subAssembly: "Drive Assy",
      level: "L2",
      quantity: 1,
      makeBuy: "Buy",
      material: "Rubber",
      unitMass: 0.1,
      unitCost: extra,
    },
  ],
})

// The same parts with another quantity of the one whose name starts so.
export const partsWithQuantity = (
  name: string,
  quantity: number
): JsonObject => ({
  parts: sheetParts.map((part) =>
    String(part.name).startsWith(name) ? { ...part, quantity } : part
  ),
})

// The payload with one cell of a table changed.
export const withCell = (
  payload: JsonObject,
  table: string,
  row: number,
  cell: JsonObject
): JsonObject => ({
  ...payload,
  [table]: rowsOf
    .parse(payload[table])
    .map((each, index) => (index === row ? { ...each, ...cell } : each)),
})

// The sheet's plan with another last week of its last cycle, 16 there.
export const planUntil = (endWeek: number): JsonObject =>
  withCell(valuesOf(CYCLE_PLAN), "cycles", 4, { endWeek })

export type Team = People & { id: string }

// The projects of this folder's tests: Kwaku leads, Esi is DE and Abena AN, and
// the lecturer is the confirmed supervisor.
export function createReviewWorld() {
  const world = createWorld()
  const { database, ctx } = world

  const setUp = world.once(async (): Promise<Team> => {
    const who = await world.setUp()
    const id = await world.start(who.kwaku, who.workspace)

    await world.join(id, who.kwaku, who.esi, ["DE"])
    await world.join(id, who.kwaku, who.abena, ["AN"])
    await world.makeReady(id, who.kwaku, who.lecturer)

    return { ...who, id }
  })

  async function save(
    { id }: Pick<Team, "id">,
    actor: string,
    toolId: string,
    values: JsonObject
  ) {
    const recordId = await currentRecordId(database, id, toolId)

    const [record] = recordId
      ? await database
          .select({ updatedAt: toolRecords.updatedAt })
          .from(toolRecords)
          .where(eq(toolRecords.id, recordId))
      : []

    return saveScreen({
      ctx: ctx(actor),
      input: {
        projectId: id,
        toolId,
        values,
        expectedUpdatedAt: record?.updatedAt,
      },
    })
  }

  // The sheet's sample on every screen of the second phase that has no record yet, with
  // its drawings and every risk settled, and Yes to its release list.
  async function fillConcepts({ id, kwaku }: Pick<Team, "id" | "kwaku">) {
    await fillScreens(
      database,
      {
        projectId: id,
        requestId: id,
        records: settledNextScreens,
      },
      async () => kwaku
    )
    await tickAll({ id }, kwaku, "02B")
  }

  // Saves what a screen holds, as a student's page would send it, changed.
  async function edit(
    team: Pick<Team, "id">,
    actor: string,
    toolId: string,
    change: (payload: JsonObject) => JsonObject
  ) {
    const recordId = await currentRecordId(database, team.id, toolId)

    const [record] = await database
      .select({ payload: toolRecords.payload })
      .from(toolRecords)
      .where(eq(toolRecords.id, recordId!))

    return save(
      team,
      actor,
      toolId,
      // As the page sends it: without what the screen copies from an earlier phase.
      change(
        withoutInherited(toolId, withoutLastNumbers(toolId, record!.payload))
      )
    )
  }

  // One cell of the first specification: another unit, or none.
  const editUnit = (team: Pick<Team, "id">, actor: string, unit: string) =>
    edit(team, actor, MASTER_SPEC, (payload) =>
      withCell(payload, "specifications", 0, { unit })
    )

  // The phase of the parts list open and filled in, as if those before it were
  // approved, with P4's hotspots, all 02E screens, its release list and both limits.
  async function openParts(team: Team, bom = MASTER_BOM_SAMPLE) {
    await database
      .insert(projectPhases)
      .values(
        (["02A", "02B", "02C", "02D", "02E"] as const).map((workbook) => ({
          projectId: team.id,
          workbook,
          state: workbook === "02E" ? ("open" as const) : ("approved" as const),
          openedAt: NOW,
          approvedAt: workbook === "02E" ? null : NOW,
        }))
      )
      .onConflictDoUpdate({
        target: [projectPhases.projectId, projectPhases.workbook],
        set: { state: "approved", approvedAt: NOW },
      })
    await database
      .insert(personProjectRoles)
      .values({ projectId: team.id, personId: team.abena, role: "CA" })
      .onConflictDoNothing()

    if (!(await currentRecordId(database, team.id, FEA_RESULTS))) {
      await database.insert(toolRecords).values({
        projectId: team.id,
        toolId: FEA_RESULTS,
        state: "locked",
        payload: sampleFeaHotspotsPayload,
      })
    }

    for (const [toolId, values] of samplePartsPhase({ bom })) {
      await save(team, team.kwaku, toolId, values)
    }

    await tickAll(team, team.kwaku, "02E")
    await setLimit(team, "budget_cap", "4200")
    await setLimit(team, "max_dry_mass", "65")
  }

  async function submitParts(team: Team, bom = MASTER_BOM_SAMPLE) {
    await openParts(team, bom)
    await sign(team, team.kwaku, "PL", { workbook: "02E" })
    await sign(team, team.esi, "DE", { workbook: "02E" })
    await sign(team, team.abena, "CA", { workbook: "02E" })
    await submit(team, team.kwaku, NOW, "02E")
  }

  // The parts list as an approved fifth phase holds it, for the picks of the sixth.
  // Without the other answers of that phase, as in the samples that stand in for it.
  async function putPartsList(team: Team) {
    await database.insert(toolRecords).values({
      projectId: team.id,
      toolId: MASTER_BOM,
      payload: sampleMasterBomSaved,
    })
  }

  // The Master Design Spec as an approved first phase holds it, with the two rows a
  // prototype is tested against.
  async function putSpecifications(team: Team) {
    await database.insert(toolRecords).values({
      projectId: team.id,
      toolId: MASTER_SPEC,
      payload: sampleTestedSpec,
    })
  }

  // The screens of the prototype with everything passed, and the cap they need.
  async function fillPrototype(
    team: Team,
    answers?: Parameters<typeof samplePrototypePhase>[0]
  ) {
    for (const [toolId, values] of samplePrototypePhase(answers)) {
      await save(team, team.kwaku, toolId, values)
    }

    await setLimit(team, "prototype_budget_cap", "4500")
  }

  const setLimit = (
    { id, lecturer }: Pick<Team, "id" | "lecturer">,
    limit: string,
    value: string,
    reason = "The department pays up to this."
  ) =>
    changeLimit({
      ctx: ctx(lecturer),
      input: { projectId: id, limit, value, reason },
      now: NOW,
    })

  const tick = (
    { id }: Pick<Team, "id">,
    actor: string,
    item: string,
    isChecked = true,
    workbook: Workbook = "02A"
  ) =>
    tickRelease({
      ctx: ctx(actor),
      input: { projectId: id, workbook, item, isChecked },
      now: NOW,
    })

  async function tickAll(
    team: Pick<Team, "id">,
    actor: string,
    workbook: Workbook
  ) {
    for (const { id } of gateOf(workbook).releases) {
      await tick(team, actor, id, true, workbook)
    }
  }

  // Everything but the signatures.
  async function complete(team: Team) {
    for (const { toolId, values } of seededScreens[0]!.records) {
      await save(team, team.kwaku, toolId, values)
    }

    await setLimit(team, "budget_cap", "4200")
    await setLimit(team, "max_dry_mass", "65")

    for (const { id } of gateOf("02A").releases) {
      await tick(team, team.kwaku, id)
    }
  }

  const view = (
    { id }: Pick<Team, "id">,
    actor: string,
    workbook: string = "02A"
  ) => readPhase({ ctx: ctx(actor), input: { projectId: id, workbook } })

  async function sign(
    team: Pick<Team, "id">,
    actor: string,
    role: SigningRole,
    {
      comment = "",
      workbook = "02A",
    }: { comment?: string; workbook?: Workbook } = {}
  ) {
    const { version } = await view(team, actor, workbook)

    await signPhase({
      ctx: ctx(actor),
      input: { projectId: team.id, workbook, role, version, comment },
      now: NOW,
    })
  }

  // Yes to the release list of the second phase too, which a change empties.
  async function signAll(team: Team, workbook: Workbook = "02A") {
    if (workbook === "02B") {
      await tickAll(team, team.kwaku, workbook)
    }

    await sign(team, team.kwaku, "PL", { workbook })
    await sign(team, team.esi, "DE", { workbook })
    await sign(team, team.abena, "AN", { workbook })
  }

  const submit = (
    { id }: Pick<Team, "id">,
    actor: string,
    now = NOW,
    workbook: string = "02A"
  ) => submitPhase({ ctx: ctx(actor), input: { projectId: id, workbook }, now })

  // Filled in, signed and submitted by the leader.
  async function submitted(team: Team, now = NOW) {
    await complete(team)
    await signAll(team)
    await submit(team, team.kwaku, now)
  }

  const submissions = ({ id }: Pick<Team, "id">) =>
    database
      .select()
      .from(phaseSubmissions)
      .where(eq(phaseSubmissions.projectId, id))
      .orderBy(asc(phaseSubmissions.submittedAt))

  async function waitingId(team: Pick<Team, "id">, ofPhase: string) {
    return (
      (await submissions(team)).findLast(
        ({ decision, workbook }) => !decision && workbook === ofPhase
      )?.id ?? "00000000-0000-4000-8000-000000000009"
    )
  }

  const sendBack = async (
    team: Pick<Team, "id">,
    actor: string,
    reason = "Compare a second motor.",
    now = NOW,
    workbook = "02A"
  ) =>
    sendBackPhase({
      ctx: ctx(actor),
      input: {
        projectId: team.id,
        workbook,
        submissionId: await waitingId(team, workbook),
        reason,
      },
      now,
    })

  const approve = async (
    team: Pick<Team, "id">,
    actor: string,
    { workbook = "02A", now = NOW } = {}
  ) =>
    approvePhase({
      ctx: ctx(actor),
      input: {
        projectId: team.id,
        workbook,
        submissionId: await waitingId(team, workbook),
      },
      now,
    })

  const requests = ({ id }: Pick<Team, "id">) =>
    database
      .select()
      .from(phaseChangeRequests)
      .where(eq(phaseChangeRequests.projectId, id))
      .orderBy(asc(phaseChangeRequests.requestedAt))

  const ask = (
    { id }: Pick<Team, "id">,
    actor: string,
    {
      workbook = "02A",
      now = NOW,
      ...fields
    }: Partial<RequestChangeFields> & { workbook?: string; now?: Date } = {}
  ) =>
    askForChange({
      ctx: ctx(actor),
      input: {
        projectId: id,
        workbook,
        reason: "The mill needs 180 kg/hr.",
        screens: [workbook === "02B" ? TRANSFORMATION : DESIGN_BRIEF],
        affectedIds: "",
        ...fields,
      },
      now,
    })

  // The request that waits, or the last one.
  async function requestId(team: Pick<Team, "id">) {
    const all = await requests(team)

    return (all.find(({ status }) => status === "requested") ?? all.at(-1))!.id
  }

  const withdraw = async (team: Pick<Team, "id">, actor: string, now = NOW) =>
    withdrawChange({
      ctx: ctx(actor),
      input: { projectId: team.id, requestId: await requestId(team) },
      now,
    })

  const reopen = async (team: Pick<Team, "id">, actor: string, now = NOW) =>
    approveChange({
      ctx: ctx(actor),
      input: { projectId: team.id, requestId: await requestId(team) },
      now,
    })

  const reject = async (
    team: Pick<Team, "id">,
    actor: string,
    reason = "The order is placed.",
    now = NOW
  ) =>
    rejectChange({
      ctx: ctx(actor),
      input: { projectId: team.id, requestId: await requestId(team), reason },
      now,
    })

  // The request the phase is open for, or the last one.
  async function openRequestId(team: Pick<Team, "id">) {
    const all = await requests(team)

    return (all.find(({ status }) => status === "approved") ?? all.at(-1))!.id
  }

  const putBack = async (
    team: Pick<Team, "id">,
    actor: string,
    { reason = "Too expensive.", now = NOW } = {}
  ) =>
    putVersionBack({
      ctx: ctx(actor),
      input: {
        projectId: team.id,
        requestId: await openRequestId(team),
        reason,
      },
      now,
    })

  // Holds the project, sends the steps, and lets go: they run in the order they
  // came. Returns what each was told.
  async function inOrder(
    { id }: Pick<Team, "id">,
    steps: (() => Promise<void>)[]
  ): Promise<string[]> {
    const client = await database.pool.connect()
    const sent: Promise<string>[] = []

    // How many wait for a lock in this database now.
    const waiting = async () =>
      (
        await database.pool.query(
          `SELECT 1 FROM pg_locks l JOIN pg_stat_activity a ON a.pid = l.pid
           WHERE NOT l.granted AND a.datname = current_database()`
        )
      ).rowCount ?? 0

    try {
      await client.query("BEGIN")
      await client.query("SELECT 1 FROM projects WHERE id = $1 FOR UPDATE", [
        id,
      ])

      for (const [index, step] of steps.entries()) {
        sent.push(refused(step()))
        await expect.poll(waiting).toBeGreaterThan(index)
      }

      await client.query("COMMIT")
    } finally {
      // Closed, not given back: after a failure its transaction is still open, and
      // the lock would stay for the tests that follow.
      client.release(true)
    }

    return Promise.all(sent)
  }

  // Ticks, signs and submits a reopened first phase, as it is or as it was edited.
  async function submitAgain(team: Team, now: Date) {
    for (const { id } of gateOf("02A").releases) {
      await tick(team, team.kwaku, id)
    }

    await signAll(team)
    await submit(team, team.kwaku, now)
  }

  const marks = ({ id }: Pick<Team, "id">) =>
    database
      .select()
      .from(phaseMarks)
      .where(eq(phaseMarks.projectId, id))
      .orderBy(asc(phaseMarks.markedAt), asc(phaseMarks.workbook))

  // These three are about the last mark, or the one given.
  const lastMark = async (team: Pick<Team, "id">) => (await marks(team)).at(-1)!

  const answer = async (
    team: Pick<Team, "id">,
    actor: string,
    { reason = "It still holds.", markId = "", now = NOW } = {}
  ) =>
    answerMark({
      ctx: ctx(actor),
      input: {
        projectId: team.id,
        markId: markId || (await lastMark(team)).id,
        reason,
      },
      now,
    })

  const agree = async (
    team: Pick<Team, "id">,
    actor: string,
    { answeredAt, now = NOW }: { answeredAt?: Date; now?: Date } = {}
  ) => {
    const mark = await lastMark(team)

    return agreeMark({
      ctx: ctx(actor),
      input: {
        projectId: team.id,
        markId: mark.id,
        answeredAt: answeredAt ?? mark.answeredAt ?? NOW,
      },
      now,
    })
  }

  const askAgain = async (
    team: Pick<Team, "id">,
    actor: string,
    { reason = "Look at the drum size.", now = NOW } = {}
  ) => {
    const mark = await lastMark(team)

    return askMarkAgain({
      ctx: ctx(actor),
      input: {
        projectId: team.id,
        markId: mark.id,
        answeredAt: mark.answeredAt ?? NOW,
        reason,
      },
      now,
    })
  }

  const records = ({ id }: Pick<Team, "id">) =>
    database
      .select()
      .from(toolRecords)
      .where(eq(toolRecords.projectId, id))
      .orderBy(asc(toolRecords.toolId))

  const statesOf = async (team: Pick<Team, "id">) =>
    (await records(team)).map(({ toolId, state }) => [toolId, state])

  const signatures = ({ id }: Pick<Team, "id">) =>
    database
      .select()
      .from(phaseSignatures)
      .where(eq(phaseSignatures.projectId, id))
      .orderBy(asc(phaseSignatures.role))

  async function phaseState(
    { id }: Pick<Team, "id">,
    workbook: Workbook = "02A"
  ) {
    const [phase] = await database
      .select({ state: projectPhases.state })
      .from(projectPhases)
      .where(
        and(
          eq(projectPhases.projectId, id),
          eq(projectPhases.workbook, workbook)
        )
      )

    return phase?.state
  }

  async function changeRoute(
    { id, kwaku }: Pick<Team, "id" | "kwaku">,
    output: ProjectForm["output"],
    newRoute?: ServiceTrack
  ) {
    await changeForm({
      ctx: ctx(kwaku),
      input: {
        projectId: id,
        revision: (await world.detailsOf(id)).revision,
        form: { ...FORM, output },
        newRoute,
      },
      now: NOW,
      open: serviceTracks,
    })
  }

  return {
    ...world,
    // Only the people and their groups, without this folder's project.
    setUpPeople: world.setUp,
    setUp,
    save,
    fillConcepts,
    edit,
    editUnit,
    openParts,
    putPartsList,
    fillPrototype,
    putSpecifications,
    submitParts,
    setLimit,
    tick,
    complete,
    view,
    sign,
    tickAll,
    signAll,
    submit,
    submitted,
    submissions,
    waitingOf: waitingId,
    sendBack,
    approve,
    requests,
    requestId,
    ask,
    withdraw,
    reopen,
    reject,
    putBack,
    openRequestId,
    inOrder,
    submitAgain,
    marks,
    answerMark: answer,
    agreeMark: agree,
    askMarkAgain: askAgain,
    records,
    statesOf,
    signatures,
    phaseState,
    changeRoute,
  }
}

// What a refused change says.
export const refused = (change: Promise<unknown>): Promise<string> =>
  change.then(
    () => "it was not refused",
    (error: Error) => error.message
  )
