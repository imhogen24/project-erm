import type { ChartDrawing } from "@imhogen/engine/fields/chart"
import type { Section } from "@imhogen/engine/pdf/record-document"
import { readPdf } from "@imhogen/engine/testing/read-pdf"
import { eq } from "drizzle-orm"
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest"

import { personCompanyRoles, toolRecords, type JsonObject } from "@/db/schema"
import { tableOf } from "@/lib/gate"
import { gateOf } from "@/lib/gates"
import {
  CAPACITY_BASIS,
  CONSTRAINT_REPORT,
  DESIGN_BRIEF,
  MASTER_SPEC,
  SYSTEM_REQS,
  TAKT_AND_TOC,
  TIME_STUDY,
} from "@/lib/tool-id"
import {
  sampleBasis,
  sampleConstraintReport,
  sampleStudy,
  sampleTaktAndToc,
} from "@/scripts/db/sample-capacity"
import { screenDataOf } from "@/server/data/screen-data"
import { readLinked, readStart } from "@/server/linked/read-linked"
import { startLinked } from "@/server/linked/start-linked"
import { screenContent, screenPdf } from "@/server/pdf/screen-pdf"
import { movePhase, openPhase } from "@/server/phases/change-phases"
import { readShownScreen } from "@/server/phases/shown-screen"
import { startingValues } from "@/server/phases/starting-values"
import {
  createReviewWorld,
  refused,
  withCell,
  type Team,
} from "@/server/phases/testing"
import { changeRoles } from "@/server/projects/change-people"
import { NOW } from "@/server/projects/testing"

vi.setConfig({ testTimeout: 30_000 })

const world = createReviewWorld()

const { database, ctx } = world

const workbook = "03B" as const

const FILE = "file:00000000-0000-4000-8000-000000000001"

const drawn = { scene: FILE, image: FILE }

afterAll(async () => {
  await database.pool.end()
})

const at = (minutes: number) => new Date(NOW.getTime() + minutes * 60_000)

const chartsIn = (sections: readonly Section[]) =>
  sections.flatMap((section): ChartDrawing[] =>
    section.kind === "diagram" && section.drawing.kind === "chart"
      ? [section.drawing]
      : []
  )

const wrongIn = ({ points }: ChartDrawing) =>
  points
    .filter(({ values }) => values.some((value) => value?.isWrong))
    .map(({ name }) => name)

async function tickAll({ id, kwaku }: Pick<Team, "id" | "kwaku">) {
  for (const { id: item } of gateOf(workbook).releases) {
    await world.tick({ id }, kwaku, item, true, workbook)
  }
}

const opened = world.once(async (): Promise<Team> => {
  const who = await world.setUpPeople()

  const id = await world.start(who.kwaku, who.workspace, {
    title: "Cassava Line with Timed Stations",
    output: "existing_process",
  })

  await changeRoles({
    ctx: ctx(who.kwaku),
    input: { projectId: id, personId: who.kwaku, roles: ["DE", "AN"] },
  })
  await world.makeReady(id, who.kwaku, who.lecturer)
  await database.transaction(async (transaction) => {
    const by = { transaction, actor: who.lecturer, projectId: id }

    await movePhase(by, {
      workbook: "03A",
      from: "open",
      to: "approved",
      now: NOW,
    })
    await openPhase(by, { workbook, now: NOW })
  })

  const team = { ...who, id }

  await world.save(team, who.kwaku, CAPACITY_BASIS, sampleBasis)
  await world.save(team, who.kwaku, TIME_STUDY, sampleStudy)
  await world.save(team, who.kwaku, TAKT_AND_TOC, {
    ...sampleTaktAndToc,
    evidenceCanvas: drawn,
  })
  await world.save(team, who.kwaku, CONSTRAINT_REPORT, sampleConstraintReport)
  await tickAll(team)

  return team
})

let team: Team

beforeEach(async () => {
  team = await opened()
})

const shownTo = async (actor: string, toolId: string, version?: string) =>
  (await readShownScreen({
    ctx: ctx(actor),
    input: { projectId: team.id, toolId, version },
  }))!

const edit = (toolId: string, change: (payload: JsonObject) => JsonObject) =>
  world.edit(team, team.kwaku, toolId, change)

const phase = () => world.view(team, team.kwaku, workbook)

const checkOf = async (id: string) =>
  (await phase()).checks.find((check) => check.id === id)!

async function approve(from: number) {
  for (const role of ["PL", "DE", "AN"] as const) {
    await world.sign(team, team.kwaku, role, { workbook })
  }

  await world.submit(team, team.kwaku, at(from), workbook)
  await world.approve(team, team.lecturer, { workbook, now: at(from + 1) })
}

describe("P2.3, P2.4, PG-2 and linked projects", () => {
  it("reacts to upstream edits on P2.1 and P2.3 and catches removed actions", async () => {
    // Changing WS-03 downtime to 20 makes it primary with cycle 50.
    await edit(CAPACITY_BASIS, (payload) =>
      withCell(payload, "stations", 2, { downtime: 20 })
    )

    const toc = await shownTo(team.kwaku, TAKT_AND_TOC)

    expect(tableOf(toc.worked, "takt")[2]).toMatchObject({
      cycle: "50",
      priority: "1 - Primary",
    })
    expect(toc.worked.primaryBottleneck).toBe(
      "WS-03 Abrasive Peeling & Manual Trimming"
    )
    expect((await checkOf("CHK-04")).problem).toBe(
      "No finding names WS-03 as the primary bottleneck. Not the primary station: TOC-01."
    )

    // Changing TOC-02 gain to 100 warns in SUM-05 while CHK-04 still reflects P2.3.
    await edit(CAPACITY_BASIS, (payload) =>
      withCell(payload, "stations", 2, { downtime: 5 })
    )
    await edit(TAKT_AND_TOC, (payload) =>
      withCell(payload, "findings", 1, { gain: 100 })
    )

    const report = await shownTo(team.kwaku, CONSTRAINT_REPORT)

    expect(tableOf(report.worked, "summary")[4]).toMatchObject({
      finding: "Gain expected from 4 findings. Below what the line needs",
      value: "580 kg/hr",
      target: "666.7 kg/hr",
      status: "Passed",
    })

    // Removing ACT-03 fails CHK-05 naming TOC-03.
    await edit(CONSTRAINT_REPORT, (payload) => ({
      ...payload,
      actions: tableOf(payload, "actions").filter(({ id }) => id !== "ACT-03"),
    }))
    expect((await checkOf("CHK-05")).problem).toBe(
      "Only 3 of 4 actions are complete. No action for TOC-03."
    )
  })

  it("includes the chart in P2.3 PDF and never stores taktChart in the database or data export", async () => {
    const { recordId } = await shownTo(team.kwaku, TAKT_AND_TOC)

    const [stored] = await database
      .select({ payload: toolRecords.payload })
      .from(toolRecords)
      .where(eq(toolRecords.id, recordId!))

    expect(stored!.payload).not.toHaveProperty("taktChart")

    expect(
      await refused(
        world.save(team, team.kwaku, TAKT_AND_TOC, {
          ...stored!.payload,
          taktChart: "not stored",
        })
      )
    ).not.toBe("it was not refused")

    const { data } = await screenDataOf({
      ctx: ctx(team.kwaku),
      input: { recordId: recordId! },
    })

    expect(data.payload).not.toHaveProperty("taktChart")
    expect(data.worked_out).not.toHaveProperty("taktChart")

    const pdf = await screenPdf({
      ctx: ctx(team.lecturer),
      input: { recordId: recordId! },
    })

    const pages = await readPdf(pdf.content)
    const text = pages.map((page) => page.text).join(" ")

    expect(text).toContain("Takt Time 25")
    expect(text).toContain("Over Takt Time")
    expect(text).toContain("WS-05")
  })

  it("enforces roles: only students write, supervisor approves and opens P6, non-members and staff are refused", async () => {
    // Supervisor only reads.
    const supervisorView = await shownTo(team.lecturer, CONSTRAINT_REPORT)

    expect(
      supervisorView.version === undefined && supervisorView.screen.can.write
    ).toBe(false)
    await expect(
      world.save(team, team.lecturer, CONSTRAINT_REPORT, sampleConstraintReport)
    ).rejects.toThrow()

    // IMHOGEN staff cannot open the screens or linked page.
    const [staff] = await database.select().from(personCompanyRoles)

    await expect(shownTo(staff!.personId, TAKT_AND_TOC)).rejects.toThrow()
    await expect(
      readLinked({
        ctx: ctx(staff!.personId),
        input: { projectId: team.id },
      })
    ).rejects.toThrow()

    // Before approval, linked projects has nothing to start yet.
    const before = await readLinked({
      ctx: ctx(team.kwaku),
      input: { projectId: team.id },
    })

    expect(before.rows).toEqual([])

    // Student cannot approve.
    for (const role of ["PL", "DE", "AN"] as const) {
      await world.sign(team, team.kwaku, role, { workbook })
    }

    await world.submit(team, team.kwaku, at(1), workbook)
    await expect(
      world.approve(team, team.kwaku, { workbook, now: at(2) })
    ).rejects.toThrow()

    // Supervisor approves -> locks P2 and opens P6 (03F).
    await world.approve(team, team.lecturer, { workbook, now: at(3) })
    expect(await world.phaseState(team, "03B")).toBe("approved")
    expect(await world.phaseState(team, "03F")).toBe("open")
  })

  it("starts ACT-02 as a product design project with its carried brief, requirements and throughput target", async () => {
    await approve(1)

    const linked = await readLinked({
      ctx: ctx(team.kwaku),
      input: { projectId: team.id },
    })

    expect(linked.rows).toHaveLength(1)
    expect(linked.rows[0]).toMatchObject({
      result: { id: "ACT-02", name: "Abrasive Drum Peeler", track: "AC-PD" },
      status: "waiting",
    })

    const startView = await readStart({
      ctx: ctx(team.kwaku),
      input: { projectId: team.id, resultId: "ACT-02" },
    })

    if ("refused" in startView) {
      throw new Error(startView.refused)
    }

    const form = {
      ...startView.startsAs,
      defenceDate: "2027-04-26",
      durationWeeks: "16",
    }

    // Supervisor cannot start a linked project.
    await expect(
      startLinked({
        ctx: ctx(team.lecturer),
        input: {
          projectId: team.id,
          resultId: "ACT-02",
          form,
          students: [team.kwaku],
        },
      })
    ).rejects.toThrow()

    // Leader starts ACT-02.
    const { projectId: linkedId } = await startLinked({
      ctx: ctx(team.kwaku),
      input: {
        projectId: team.id,
        resultId: "ACT-02",
        form,
        students: [team.kwaku],
      },
    })

    // Make the new project ready so its first phase (02A) opens; the source's
    // confirmed supervisor was carried over and invited automatically.
    await world.accept(linkedId, team.lecturer)
    await world.propose(linkedId, team.kwaku)
    await world.agree(linkedId, team.lecturer)

    const brief = await startingValues(ctx(team.kwaku), {
      projectId: linkedId,
      toolId: DESIGN_BRIEF,
    })

    const reqs = await startingValues(ctx(team.kwaku), {
      projectId: linkedId,
      toolId: SYSTEM_REQS,
    })

    const spec = await startingValues(ctx(team.kwaku), {
      projectId: linkedId,
      toolId: MASTER_SPEC,
    })

    expect(brief.backgroundContext).toContain(
      'Custom machine ACT-02 of "Cassava Line with Timed Stations", from P2 Capacity and bottleneck.'
    )
    expect(
      tableOf(reqs, "requirements")
        .slice(0, 2)
        .map(({ statement, priority }) => [statement, priority])
    ).toEqual([
      [
        "Meet the design duty: Redesign abrasive drum clearance & roller geometry to cut manual re-trimming by 70%.",
        "F",
      ],
      [
        "Finish a batch of 500 kg within 25 min, setup and downtime included.",
        "F",
      ],
    ])
    expect(tableOf(spec, "specifications")[0]).toMatchObject({
      property: "Pr1 Function",
      parameter: "Throughput",
      comparison: "At least",
      target: 1200,
      unit: "kg/hr",
      priority: "F",
    })
  })

  it("blocks starting a linked project while open for a change, and keeps version 1 numbers and chart", async () => {
    await approve(1)

    const tocRecord = (await shownTo(team.kwaku, TAKT_AND_TOC)).recordId!

    const chartRedBars = async (version?: string) => {
      const { content } = await screenContent({
        ctx: ctx(team.kwaku),
        input: {
          recordId: tocRecord,
          ...(version !== undefined && { version }),
        },
      })

      return chartsIn(content.sections).map(wrongIn)[0]!
    }

    expect(await chartRedBars()).toEqual(["WS-03", "WS-05"])

    // Capture the form before reopening so we can attempt to start while open.
    const beforeChange = await readStart({
      ctx: ctx(team.kwaku),
      input: { projectId: team.id, resultId: "ACT-02" },
    })

    if ("refused" in beforeChange) {
      throw new Error(beforeChange.refused)
    }

    // Reopen phase 03B with a change request.
    await world.ask(team, team.kwaku, {
      workbook,
      screens: [CAPACITY_BASIS, TAKT_AND_TOC],
      now: at(3),
    })
    await world.reopen(team, team.lecturer, at(4))

    // While open for a change, no linked project can start.
    const duringChange = await readLinked({
      ctx: ctx(team.kwaku),
      input: { projectId: team.id },
    })

    expect(duringChange.rows[0]?.isChanging).toBe(true)
    expect(
      duringChange.whyNone ?? duringChange.rows[0]?.start?.refused
    ).toBeDefined()
    await expect(
      startLinked({
        ctx: ctx(team.kwaku),
        input: {
          projectId: team.id,
          resultId: "ACT-02",
          form: {
            ...beforeChange.startsAs,
            defenceDate: "2027-04-26",
            durationWeeks: "16",
          },
          students: [team.kwaku],
        },
      })
    ).rejects.toThrow()

    // Lower WS-03 cycle to 24 (within takt): setup 0, downtime 0 isn't allowed, so reduce
    // WS-03 setup from 4 to 1 and downtime from 5 to 0 -> cycle = 26 + 1 + 0 = 27, OR
    // raise shift takt by lowering throughput from 1200 to 800 -> takt = 37.5 min!
    // At takt 37.5, WS-03 (35) is within takt and only WS-05 (48) is red!
    await edit(CAPACITY_BASIS, (payload) => ({
      ...payload,
      throughput: 800,
    }))
    await tickAll(team)
    await approve(6)

    // Version 2 has only WS-05 red, and takt 37.5.
    expect(await chartRedBars()).toEqual(["WS-05"])
    expect(
      tableOf((await shownTo(team.kwaku, TAKT_AND_TOC)).worked, "takt")[2]
    ).toMatchObject({
      takt: "37.5",
      status: "Within takt",
    })

    // Version 1 keeps its old numbers (takt 25) and old chart (WS-03 and WS-05 red).
    expect(await chartRedBars("1")).toEqual(["WS-03", "WS-05"])
    expect(
      tableOf((await shownTo(team.kwaku, TAKT_AND_TOC, "1")).worked, "takt")[2]
    ).toMatchObject({
      takt: "25",
      status: "Bottleneck (over takt)",
    })

    // Now that version 2 is approved, ACT-02 can start again.
    const afterReapproval = await readLinked({
      ctx: ctx(team.kwaku),
      input: { projectId: team.id },
    })

    expect(afterReapproval.whyNone).toBeUndefined()
    expect(afterReapproval.rows[0]?.isChanging).toBe(false)
    expect(afterReapproval.rows[0]?.start?.refused).toBeUndefined()
  })
})
