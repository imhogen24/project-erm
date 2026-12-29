import type { JsonObject } from "@imhogen/engine/db/schema"
import { createFakeTransport } from "@imhogen/engine/email"
import { columns } from "@imhogen/engine/records/record"
import { assertSubmittable } from "@imhogen/engine/records/submit-checks"
import { ValidationError } from "@imhogen/engine/records/validate"
import { and, eq } from "drizzle-orm"
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest"

import {
  people,
  personProfiles,
  projects,
  toolRecords,
  type ServiceTrack,
} from "@/db/schema"
import type { Workbook } from "@/db/workbook-list"
import {
  createTestDatabase,
  resetTestData,
  restoreSystemPerson,
  startOf,
  testDatabaseUrl,
} from "@/db/testing"
import { ABOVE_ZERO } from "@/lib/calculations"
import { tableOf } from "@/lib/gate"
import type { SigningRole } from "@/lib/phase-signers"
import { passingTagAnswers } from "@/lib/tag-parity"
import {
  CONSTRAINT_REPORT,
  EQUIPMENT_DATASHEETS,
  EQUIPMENT_SCHEDULE,
  SITE_UTILITY_BALANCE,
  TAG_PARITY,
  toolIdOf,
  UTILITY_INFRA_CIVIL,
  VAULT_LOCK,
} from "@/lib/tool-id"
import { passingVaultAnswers } from "@/lib/vault-lock"
import { withSamples } from "@/scripts/db/all-samples"
import { sampleEffort } from "@/scripts/db/line-closing-answers"
import {
  closingLines,
  IMPROVED_LINE_PROJECT,
  improvedLineLead,
  NEW_LINE_PROJECT,
  newLineLead,
} from "@/scripts/db/samples/rdp-452"
import { seed } from "@/scripts/db/seed-users"
import { screenDataOf } from "@/server/data/screen-data"
import { linksFrom } from "@/server/linked/links"
import { screenContent } from "@/server/pdf/screen-pdf"
import { thesisContent } from "@/server/pdf/thesis-pdf"
import { hideMyName, showMyName } from "@/server/portfolio/portfolio-names"
import { readPublicPortfolio } from "@/server/portfolio/public-portfolio"
import { readPortfolio } from "@/server/portfolio/read-portfolio"
import { sharePortfolio } from "@/server/portfolio/share-portfolio"
import { closeProject } from "@/server/projects/close-project"
import { closeFeedback, logFeedback } from "@/server/thesis/feedback"
import { approvedWorkForLastPhase } from "@/server/thesis/last-phase-approved"
import { offeredTo } from "@/server/thesis/offered-work"
import {
  readChapterReview,
  readThesisReview,
} from "@/server/thesis/read-review"
import { approveChapter, handOverChapter } from "@/server/thesis/review-chapter"
import { unlockCleanCopy } from "@/server/workspaces/clean-copy"

import { askForChange } from "./ask-change"
import { approveChange } from "./decide-change"
import { approvePhase } from "./decide-phase"
import { openChangesOf } from "./read-changes"
import { readPhase } from "./read-phase"
import { saveScreen } from "./save-screen"
import { readShownScreen } from "./shown-screen"
import { signPhase, tickRelease } from "./sign-phase"
import { submitPhase } from "./submit-phase"

vi.setConfig({ testTimeout: 120_000, hookTimeout: 120_000 })

const database = createTestDatabase()

const ctx = (actor: string) => ({
  database,
  actor,
  transport: createFakeTransport(),
})

const personId = async (email: string) =>
  (
    await database
      .select({ id: people.id })
      .from(people)
      .where(eq(people.email, email))
  )[0]!.id

const projectOf = async (requestId: string, leader: string) => {
  const [project] = await database
    .select({ id: projects.id, track: projects.serviceTrack })
    .from(projects)
    .where(eq(projects.requestId, requestId))

  return { ...project!, leader: await personId(leader) }
}

// Made once by the seed, whose every step is the app's own.
const start = startOf(database, async () => {
  await resetTestData(database)
  await restoreSystemPerson(database)
  await seed(testDatabaseUrl(), withSamples([closingLines]))

  return {
    line: await projectOf(NEW_LINE_PROJECT, newLineLead.email),
    improved: await projectOf(IMPROVED_LINE_PROJECT, improvedLineLead.email),
    supervisor: await personId("supervisor.cl3@university.example"),
    ops: await personId("ops@imhogen.example"),
  }
})

type Project = { id: string; track: ServiceTrack; leader: string }

let made: Awaited<ReturnType<typeof start>>

beforeEach(async () => {
  made = await start()
})

afterAll(async () => {
  await database.pool.end()
})

const CHECKLIST = "checklist"

const MACHINES = "customMachines"

// The places of the rows.
const P1 = 1

const P6 = 6

const screen = async ({ id, leader }: Project, toolId: string = VAULT_LOCK) =>
  (await readShownScreen({
    ctx: ctx(leader),
    input: { projectId: id, toolId },
  }))!

const recordOf = async ({ id }: Project, toolId: string = VAULT_LOCK) =>
  (
    await database
      .select(columns)
      .from(toolRecords)
      .where(and(eq(toolRecords.projectId, id), eq(toolRecords.toolId, toolId)))
  )[0]

const save = async (
  project: Project,
  values: JsonObject,
  toolId: string = VAULT_LOCK
) =>
  saveScreen({
    ctx: ctx(project.leader),
    input: {
      projectId: project.id,
      toolId,
      values,
      expectedUpdatedAt: (await recordOf(project, toolId))?.updatedAt,
    },
  })

const approvedWork = ({ id, track }: Project) =>
  approvedWorkForLastPhase(database, { id, serviceTrack: track })

const passing = async (project: Project) =>
  passingVaultAnswers(await approvedWork(project))

const lastPhase = ({ id, leader }: Project) =>
  readPhase({ ctx: ctx(leader), input: { projectId: id, workbook: "03H" } })

const hoursCheck = async (project: Project) => {
  const { checks } = await lastPhase(project)
  const { found, problem } = checks.find(({ id }) => id === "G-8.3")!

  return { found, problem }
}

const wrongOn = async (project: Project) =>
  (await lastPhase(project)).screens.find(
    ({ toolId }) => toolId === VAULT_LOCK
  )!.wrong

const statusesOf = async (project: Project) =>
  tableOf((await screen(project)).worked, CHECKLIST).map(({ status }) => status)

const machinesOf = async (project: Project) =>
  tableOf((await screen(project)).worked, MACHINES).map(
    ({ machine, status }) => [machine, status]
  )

// The answers with other cells in one row of the hours.
const withRow = (values: JsonObject, index: number, cells: JsonObject) => ({
  hours: tableOf(values, "hours").map((row, at) =>
    at === index ? { ...row, ...cells } : row
  ),
})

async function refusedCells(project: Project) {
  const record = await recordOf(project)

  try {
    await database.transaction((transaction) =>
      assertSubmittable(transaction, record!)
    )

    return []
  } catch (error) {
    if (error instanceof ValidationError) {
      return error.errors.map(({ row, column }) => `${row} ${column}`)
    }

    throw error
  }
}

async function tickAll({ id: projectId, leader }: Project, workbook: Workbook) {
  const at = { projectId, workbook }
  const { releases } = await readPhase({ ctx: ctx(leader), input: at })

  for (const { id: item, isChecked } of releases) {
    if (!isChecked) {
      await tickRelease({
        ctx: ctx(leader),
        input: { ...at, item, isChecked: true },
      })
    }
  }
}

// Answers the release list, signs and submits a phase as it is.
async function submit(
  project: Project,
  workbook: Workbook,
  roles: readonly SigningRole[]
) {
  const { id: projectId, leader } = project
  const at = { projectId, workbook }

  await tickAll(project, workbook)

  const { checks, screens, version } = await readPhase({
    ctx: ctx(leader),
    input: at,
  })

  expect(checks.filter(({ problem }) => problem)).toEqual([])
  expect(screens.filter(({ wrong }) => wrong > 0)).toEqual([])

  for (const role of roles) {
    await signPhase({
      ctx: ctx(leader),
      input: { ...at, role, version, comment: "" },
    })
  }

  await submitPhase({ ctx: ctx(leader), input: at })
}

async function approve({ id: projectId }: Project, workbook: Workbook) {
  const at = { projectId, workbook }

  const { waitingId } = await readPhase({
    ctx: ctx(made.supervisor),
    input: at,
  })

  await approvePhase({
    ctx: ctx(made.supervisor),
    input: { ...at, submissionId: waitingId! },
  })
}

// Every audit on Pass, the hours complete, every chapter handed over and approved, and
// every point of the defence closed, each through the app's own step.
async function finishWork(project: Project) {
  const { id: projectId, leader } = project

  await save(
    project,
    passingTagAnswers(await approvedWork(project)),
    TAG_PARITY
  )
  await save(project, await passing(project))

  const thesis = () =>
    readThesisReview({ ctx: ctx(made.supervisor), input: { projectId } })

  for (const { toolId, leftOut } of (await thesis()).chapters) {
    if (leftOut !== undefined) {
      continue
    }

    const input = { projectId, toolId }
    const box = () => readChapterReview({ ctx: ctx(made.supervisor), input })

    if (!(await recordOf(project, toolId))) {
      const offered = await offeredTo(database, projectId, toolId)

      await save(
        project,
        {
          sections: [
            {
              heading: "Summary",
              text: "It works.",
              ...(offered?.needsPart && { approved: offered.parts[0] }),
            },
          ],
        },
        toolId
      )
    }

    if (!(await box())?.review) {
      await handOverChapter({ ctx: ctx(leader), input })
    }

    const now = await box()

    if (now?.review === "waiting") {
      await approveChapter({
        ctx: ctx(made.supervisor),
        input: { ...input, hash: now.hash!, seen: "waiting" },
      })
    }
  }

  await logFeedback({
    ctx: ctx(made.supervisor),
    input: {
      projectId,
      saidBy: "panel",
      comment: "Say what the new layout cost.",
      chapters: [toolIdOf("03H", "CH-08")],
      owners: ["PL"],
      targetDate: "",
    },
  })

  for (const { id: feedbackId, status } of (await thesis()).feedback) {
    if (status !== "closed") {
      await closeFeedback({
        ctx: ctx(made.supervisor),
        input: { projectId, feedbackId },
      })
    }
  }
}

describe("saving and submitting", () => {
  it.each([
    ["line", [1, 2], "6 of 6"],
    ["improved", [3, 4, 5], "5 of 5"],
  ] as const)(
    "keeps what is typed in the rows that are needed, and submits it (%s)",
    async (which, unneeded, found) => {
      const project = made[which]
      const values = await passing(project)

      await finishWork(project)

      const saved = tableOf((await screen(project)).values, "hours")

      expect(saved).toHaveLength(8)

      for (const [index, sent] of tableOf(values, "hours").entries()) {
        const isUnneeded = unneeded.some((row) => row === index)

        expect(sent.finding === undefined).toBe(isUnneeded)
        expect([
          saved[index]!.finding,
          saved[index]!.estimated,
          saved[index]!.actual,
          saved[index]!.rating,
        ]).toEqual([sent.finding, sent.estimated, sent.actual, sent.rating])
      }

      expect(await refusedCells(project)).toEqual([])
      expect(await hoursCheck(project)).toEqual({ found, problem: undefined })
      await submit(project, "03H", ["PL", "DE", "AN"])
      expect((await recordOf(project))!.state).toBe("submitted")
      expect(tableOf((await recordOf(project))!.payload, "hours")).toEqual(
        saved.map((row) => expect.objectContaining(row))
      )
    }
  )

  it("refuses an empty cell in every row that is needed, and in no other", async () => {
    for (const [project, rows] of [
      [made.line, [0, 3, 4, 5, 6, 7]],
      [made.improved, [0, 1, 2, 6, 7]],
    ] as const) {
      await save(project, {
        hours: tableOf(sampleEffort, "hours").map(({ phase }) => ({
          phase: phase!,
        })),
      })

      const cells = rows.flatMap((row) =>
        ["finding", "estimated", "actual", "rating"].map(
          (column) => `${row} ${column}`
        )
      )

      expect((await refusedCells(project)).toSorted()).toEqual(cells.toSorted())
      expect(await wrongOn(project)).toBe(cells.length)
    }
  })

  it("refuses hours not above 0 with a message, and counts them only in needed rows", async () => {
    const { line } = made

    await save(line, withRow(sampleEffort, P6, { estimated: 0 }))
    expect(await wrongOn(line)).toBe(1)
    expect(await refusedCells(line)).toEqual([`${P6} estimated`])
    await expect(
      database.transaction(async (transaction) =>
        assertSubmittable(transaction, (await recordOf(line))!)
      )
    ).rejects.toMatchObject({
      errors: [expect.objectContaining({ message: ABOVE_ZERO })],
    })

    // Left by an earlier route, as no save stores it.
    await save(line, sampleEffort)
    await database
      .update(toolRecords)
      .set({ payload: withRow(sampleEffort, P1, { estimated: 0 }) })
      .where(eq(toolRecords.id, (await recordOf(line))!.id))
    expect(await wrongOn(line)).toBe(0)
    expect(await refusedCells(line)).toEqual([])
  })

  it("stores nothing that is sent for a row that is not needed, on the first save and later", async () => {
    const { improved } = made

    for (const finding of ["Sent all the same", "Sent again"]) {
      await save(improved, {
        hours: tableOf(sampleEffort, "hours").map(({ phase }) => ({
          phase: phase!,
          finding,
          estimated: 5,
          actual: 5,
          rating: "On Target",
        })),
      })

      const rows = tableOf((await recordOf(improved))!.payload, "hours")

      for (const [index, row] of rows.entries()) {
        const isUnneeded = [3, 4, 5].includes(index)

        for (const column of ["finding", "estimated", "actual", "rating"]) {
          expect([index, column, column in row]).toEqual([
            index,
            column,
            !isUnneeded,
          ])
        }
      }

      expect((await screen(improved)).worked).toMatchObject({
        estimatedHours: "25",
      })
    }
  })

  it("takes no word of a request about Needed?, the machines or the checklist", async () => {
    const { improved } = made

    await save(improved, await passing(improved))

    const before = (await screen(improved)).worked

    for (const sent of [
      withRow(await passing(improved), 3, { needed: "Yes" }),
      { ...(await passing(improved)), [MACHINES]: [{ machine: "EQ-99" }] },
      { ...(await passing(improved)), [CHECKLIST]: [{ status: "Done" }] },
    ]) {
      // Refused or passed by, it changes nothing.
      await save(improved, sent).catch(() => undefined)
      expect((await screen(improved)).worked).toEqual(before)
    }

    const { payload } = (await recordOf(improved))!

    expect(payload).not.toHaveProperty(MACHINES)
    expect(payload).not.toHaveProperty(CHECKLIST)
    expect(JSON.stringify(payload)).not.toContain("needed")
  })
})

describe("who sees it", () => {
  it("lets the supervisor read it and type nothing, and is not there for staff", async () => {
    const { line, supervisor, ops } = made
    const input = { projectId: line.id, toolId: VAULT_LOCK }
    const shown = await readShownScreen({ ctx: ctx(supervisor), input })

    expect(shown?.worked.estimatedHours).toBe("101")
    await expect(
      saveScreen({
        ctx: ctx(supervisor),
        input: {
          ...input,
          values: sampleEffort,
          expectedUpdatedAt: (await recordOf(line))!.updatedAt,
        },
      })
    ).rejects.toThrow()
    await expect(readShownScreen({ ctx: ctx(ops), input })).rejects.toThrow(
      "Page not found"
    )
  })
})

describe("the custom machines", () => {
  const linkedOf = async ({ id }: Project) =>
    (await linksFrom(database, id))[0]!.project

  it("name a linked project and never its address", async () => {
    const { line, improved } = made
    const linked = await linkedOf(line)
    const { around, worked } = await screen(line)

    expect(tableOf(worked, MACHINES)[0]).toEqual({
      machine: "EQ-02",
      name: "Abrasive Drum Peeler (Food-Grade)",
      from: "P4",
      status: "Linked",
      project: `${linked.name}, ${linked.requestId}`,
    })
    // All that the page is given.
    expect(JSON.stringify([around, worked])).not.toContain(linked.id)

    expect(tableOf((await screen(improved)).worked, MACHINES)).toEqual([
      expect.objectContaining({
        name: "Abrasive Drum Peeler",
        from: "P2",
        status: "Waiting list",
        project: "-",
      }),
    ])
  })

  it("wait again once their project is closed early, and ARC-03 stays Done", async () => {
    const { line } = made

    expect(await machinesOf(line)).toEqual([
      ["EQ-02", "Linked"],
      ["EQ-05", "Waiting list"],
      ["EQ-07", "Waiting list"],
    ])
    await closeProject({
      ctx: ctx(line.leader),
      input: {
        projectId: (await linkedOf(line)).id,
        reason: "The semester ended",
      },
    })
    expect(await machinesOf(line)).toEqual([
      ["EQ-02", "Waiting list"],
      ["EQ-05", "Waiting list"],
      ["EQ-07", "Waiting list"],
    ])
    expect((await statusesOf(line))[2]).toBe("Done")
  })

  it("are Finished once their project is, and end no signature", async () => {
    const { line } = made
    const at = { projectId: line.id, workbook: "03H" as const }

    await finishWork(line)
    await tickAll(line, "03H")

    const { version } = await lastPhase(line)

    await signPhase({
      ctx: ctx(line.leader),
      input: { ...at, role: "PL", version, comment: "" },
    })
    await database
      .update(projects)
      .set({ status: "completed" })
      .where(eq(projects.id, (await linkedOf(line)).id))

    expect((await machinesOf(line))[0]).toEqual(["EQ-02", "Finished"])

    const now = await lastPhase(line)

    expect(now.version).toBe(version)
    expect(now.signOffs.find(({ key }) => key === "PL")!.date).toBeTruthy()
  })

  it("keep one that a later change took out of P4 while its project runs", async () => {
    const { line } = made
    const at = { projectId: line.id, workbook: "03D" as const }

    await askForChange({
      ctx: ctx(line.leader),
      input: {
        ...at,
        reason: "A bought peeler does the work",
        screens: [EQUIPMENT_SCHEDULE],
        affectedIds: "EQ-02",
      },
    })

    const [request] = await openChangesOf(database, [line.id])

    await approveChange({
      ctx: ctx(made.supervisor),
      input: { projectId: line.id, requestId: request!.id },
    })

    // Another machine, which is bought, does the work of EQ-02.
    const edit = async (
      toolId: string,
      table: string,
      change: (rows: JsonObject[]) => JsonObject[]
    ) => {
      const { values, tool } = await screen(line, toolId)

      const typed = Object.fromEntries(
        tool.fields.flatMap((field) =>
          values[field.key] === undefined ||
          ("systemFilled" in field && field.systemFilled)
            ? []
            : [[field.key, values[field.key]!]]
        )
      )

      await save(
        line,
        { ...typed, [table]: change(tableOf(values, table)) },
        toolId
      )
    }

    const demand = tableOf(
      (await screen(line, SITE_UTILITY_BALANCE)).values,
      "equipmentDemand"
    ).find(({ id }) => id === "EQ-02")!

    await edit(EQUIPMENT_SCHEDULE, "equipment", (rows) => [
      ...rows.filter(({ id }) => id !== "EQ-02"),
      // Without its ID, so the save gives it a new one.
      ...rows
        .filter(({ id }) => id === "EQ-02")
        .map((row) => ({
          ...Object.fromEntries(
            Object.entries(row).filter(([key]) => key !== "id")
          ),
          route: "Buy (OEM/COTS)",
        })),
    ])
    await edit(EQUIPMENT_DATASHEETS, "datasheets", (rows) =>
      rows.map((row) =>
        row.machine === "EQ-02" ? { ...row, machine: "EQ-11" } : row
      )
    )
    await edit(SITE_UTILITY_BALANCE, "equipmentDemand", (rows) =>
      rows.map((row) => (row.id === "EQ-11" ? { ...demand, id: "EQ-11" } : row))
    )
    await edit(UTILITY_INFRA_CIVIL, "civilTies", (rows) =>
      rows.map((row) => ({
        ...row,
        equipment: String(row.equipment).replace("EQ-02", "EQ-11"),
      }))
    )
    await submit(line, "03D", ["PL", "DE", "AN"])
    await approve(line, "03D")

    expect(await machinesOf(line)).toEqual([
      ["EQ-02", "Linked"],
      ["EQ-05", "Waiting list"],
      ["EQ-07", "Waiting list"],
    ])
    expect((await statusesOf(line))[2]).toBe("Done")
  })

  it("are none for a project without any, on the page and in the PDF", async () => {
    const { improved } = made

    await save(improved, await passing(improved))

    const report = (await recordOf(improved, CONSTRAINT_REPORT))!

    await database
      .update(toolRecords)
      .set({ payload: { ...report.payload, actions: [] } })
      .where(eq(toolRecords.id, report.id))

    expect(await machinesOf(improved)).toEqual([])
    expect((await statusesOf(improved))[2]).toBe("Not needed")

    const input = { recordId: (await recordOf(improved))!.id }

    const { content } = await screenContent({
      ctx: ctx(improved.leader),
      input,
    })

    expect(
      content.sections.find(({ title }) => title === "Custom machines")
    ).toMatchObject({ rows: [], emptySays: "No custom machines." })
  })
})

describe("the PDF and the export", () => {
  it("say the same as the page", async () => {
    const { line } = made
    const input = { recordId: (await recordOf(line))!.id }
    const { content } = await screenContent({ ctx: ctx(line.leader), input })

    const rowsOf = (title: string) => {
      const found = content.sections.find((each) => each.title === title)

      return found?.kind === "table" ? found.rows : []
    }

    expect(rowsOf("Closing checklist").map((row) => row.at(-1))).toEqual(
      await statusesOf(line)
    )
    expect(rowsOf("Custom machines").map((row) => [row[0], row[3]])).toEqual(
      await machinesOf(line)
    )

    const hours = rowsOf("Hours and findings")

    expect(hours[P1]!.slice(1)).toEqual([
      "Not needed",
      "-",
      "-",
      "-",
      "-",
      "-",
      "-",
    ])
    expect(hours[P6]!.slice(5)).toEqual(["+0.5", "+2.6%", "On Target"])

    const { data } = await screenDataOf({ ctx: ctx(line.leader), input })

    expect(data.worked_out).toMatchObject({
      estimatedHours: "101",
      actualHours: "99.5",
      varianceHours: "-1.5 h",
      variancePercent: "-1.5%",
      estimate: "Within 10%",
    })
  })
})

describe("the two pictures of the thesis cover", () => {
  const COVER = toolIdOf("03H", "CH-01")

  const without = (values: JsonObject, key: string): JsonObject =>
    Object.fromEntries(Object.entries(values).filter(([each]) => each !== key))

  const picturesNow = async ({ id, leader }: Project) => {
    const { content } = await thesisContent({
      ctx: ctx(leader),
      input: { projectId: id },
    })

    return (content.titleSheet!.pictures ?? []).flatMap((picture) =>
      picture ? [picture.under] : []
    )
  }

  const factsNow = async ({ id, leader }: Project) =>
    (
      await thesisContent({ ctx: ctx(leader), input: { projectId: id } })
    ).content.titleSheet!.facts.map(({ label }) => label)

  it("stand on the title sheet with their captions, and one alone without", async () => {
    const { line } = made
    const { payload } = (await recordOf(line, COVER))!

    expect(await picturesNow(line)).toEqual([
      "Plant layout",
      "Process flow sheet",
    ])
    // Only research says what it does not cover.
    expect(await factsNow(line)).not.toContain("Limits of this research")
    await save(line, without(payload, "secondPicture"), COVER)
    expect(await picturesNow(line)).toEqual([undefined])
    await save(line, without(payload, "cover"), COVER)
    expect(await picturesNow(line)).toEqual([undefined])
  })

  it("take the approval of CH-01 back when the process flow sheet is added or changed", async () => {
    const { line, supervisor } = made
    const input = { projectId: line.id, toolId: COVER }
    const box = () => readChapterReview({ ctx: ctx(supervisor), input })
    const { payload } = (await recordOf(line, COVER))!
    const { secondPicture, ...alone } = payload

    const pass = async () => {
      await handOverChapter({ ctx: ctx(line.leader), input })
      await approveChapter({
        ctx: ctx(supervisor),
        input: { ...input, hash: (await box())!.hash!, seen: "waiting" },
      })
      expect((await box())!.review).toBe("approved")
    }

    expect((await box())!.review).toBe("approved")

    // Another picture there: that of the layout.
    await save(line, { ...payload, secondPicture: payload.cover! }, COVER)
    expect((await box())!.review).toBe("changed")

    await save(line, alone, COVER)
    await pass()
    await save(line, { ...alone, secondPicture: secondPicture! }, COVER)
    expect((await box())!.review).toBe("changed")
  })
})

describe("the whole way of an existing line", () => {
  it("ends in a finished project whose page a visitor opens, with no personal data on it", async () => {
    const { improved } = made
    const { id: projectId, leader } = improved

    await finishWork(improved)
    await submit(improved, "03H", ["PL", "DE", "AN"])
    // The final approval waits for the closing fee where payments can be taken.
    await database.transaction((transaction) =>
      unlockCleanCopy(transaction, projectId)
    )
    await approve(improved, "03H")

    const [project] = await database
      .select({ status: projects.status })
      .from(projects)
      .where(eq(projects.id, projectId))

    expect(project!.status).toBe("completed")
    expect(await statusesOf(improved)).toEqual([
      "Done",
      "Done",
      "Done",
      "Optional",
      "Done",
      "Done",
    ])

    const by = { ctx: ctx(leader), input: { projectId } }

    await showMyName(by)
    await sharePortfolio(by)

    const { code } = await readPortfolio(by)

    const visit = () =>
      readPublicPortfolio({ database, viewer: undefined, code })

    expect((await visit()).team).toEqual([
      expect.objectContaining({ name: improvedLineLead.name }),
    ])

    // Nobody who did not agree is named, and nobody's phone or email is there.
    await hideMyName(by)

    const page = JSON.stringify(await visit())

    const persons = await database
      .select({
        name: people.name,
        email: people.email,
        phone: personProfiles.phone,
      })
      .from(people)
      .leftJoin(personProfiles, eq(personProfiles.personId, people.id))

    expect(persons.length).toBeGreaterThan(2)

    for (const { name, email, phone } of persons) {
      expect(page).not.toContain(name)
      expect(page).not.toContain(email)
      expect(phone === null || !page.includes(phone)).toBe(true)
    }

    expect(page).not.toMatch(/@|\+233/)
  })
})
