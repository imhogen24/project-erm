import { createFakeTransport } from "@imhogen/engine/email"
import { addComment } from "@imhogen/engine/comments/comments"
import { eq } from "drizzle-orm"
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest"

import { people, projects, type JsonObject } from "@/db/schema"
import {
  createTestDatabase,
  resetTestData,
  restoreSystemPerson,
  testDatabaseUrl,
} from "@/db/testing"
import { tableOf } from "@/lib/gate"
import { ORGANS, PARITY_INDEX } from "@/lib/tool-id"
import { withSamples } from "@/scripts/db/all-samples"
import {
  THESIS_PROJECT,
  thesisLead,
  thesisSample,
} from "@/scripts/db/samples/rdp-399"
import {
  FOOT_PEDAL_PROJECT,
  finalApprovalSample,
} from "@/scripts/db/samples/rdp-410"
import {
  CLOSING_PROJECT,
  closingLead,
  closingSample,
} from "@/scripts/db/samples/rdp-445"
import { sampleParityValues } from "@/scripts/db/peeler-answers"
import { seed } from "@/scripts/db/seed-users"
import { screenDataOf } from "@/server/data/screen-data"
import { changeLimit } from "@/server/limits/change-limit"
import { screenContent } from "@/server/pdf/screen-pdf"
import { askForChange } from "@/server/phases/ask-change"
import { approveChange } from "@/server/phases/decide-change"
import { approvePhase } from "@/server/phases/decide-phase"
import { openChangesOf } from "@/server/phases/read-changes"
import { openMarksOf } from "@/server/phases/read-marks"
import { readPhase } from "@/server/phases/read-phase"
import { saveScreen } from "@/server/phases/save-screen"
import { readShownScreen } from "@/server/phases/shown-screen"
import { signPhase, tickRelease } from "@/server/phases/sign-phase"
import { submitPhase } from "@/server/phases/submit-phase"

vi.setConfig({ testTimeout: 120_000 })

// As the screen says them.
const BEING_CHANGED = "Being changed"

const NONE = "None"

const PASS = "Pass"

const FAIL = "Fail"

const NOT_MET = "Not met"

const SHOWN = "Shown"

const VERIFIED = "Verified"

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

const projectIdOf = async (requestId: string) =>
  (
    await database
      .select({ id: projects.id })
      .from(projects)
      .where(eq(projects.requestId, requestId))
  )[0]!.id

beforeEach(async () => {
  await resetTestData(database)
  await restoreSystemPerson(database)
})

afterAll(async () => {
  await database.pool.end()
})

describe("P7.1 Parity & TDP Index with approved work in force", () => {
  it("isolates drafts while an earlier phase is open for a change, then surfaces broken links and marks P7 on approval", async () => {
    await seed(testDatabaseUrl(), withSamples([closingSample]))

    const projectId = await projectIdOf(CLOSING_PROJECT)
    const efua = await personId(closingLead.email)
    const supervisor = await personId("supervisor.cl3@university.example")
    const ops = await personId("ops@imhogen.example")

    // Access rules: IMHOGEN staff gets NOT_FOUND; supervisor reads and comments on an audit row.
    await expect(
      readShownScreen({
        ctx: ctx(ops),
        input: { projectId, toolId: PARITY_INDEX },
      })
    ).rejects.toMatchObject({ code: "NOT_FOUND" })

    const supView = await readShownScreen({
      ctx: ctx(supervisor),
      input: { projectId, toolId: PARITY_INDEX },
    })

    expect(supView).toBeDefined()

    if (!supView || supView.version) {
      throw new Error("The supervisor sees no P7.1 as it is now")
    }

    expect(supView.screen.can.write).toBe(false)

    const comment = await addComment({
      ctx: ctx(supervisor),
      input: {
        recordId: supView.recordId!,
        body: "Confirm ORG-08 bracket mounting on CG-07.",
        row: { field: "audits", key: "QA-02" },
      },
    })

    expect(comment.id).toBeTruthy()

    // Reopen 02B with an approved change request, and remove ORG-01 in a draft!
    await askForChange({
      ctx: ctx(efua),
      input: {
        projectId,
        workbook: "02B",
        reason: "Simplify organ list",
        screens: [ORGANS],
        affectedIds: "ORG-01",
      },
    })

    const [request] = await openChangesOf(database, [projectId])

    await approveChange({
      ctx: ctx(supervisor),
      input: { projectId, requestId: request!.id },
    })

    const organsDraft = await readShownScreen({
      ctx: ctx(efua),
      input: { projectId, toolId: ORGANS },
    })

    if (!organsDraft || organsDraft.version) {
      throw new Error("There is no draft of the organs to change")
    }

    const workedOut = [
      "lastOrgan",
      "winningConcept",
      "organCount",
      "frozenCount",
    ]

    const editableOrgans = Object.fromEntries(
      Object.entries(organsDraft.values).filter(
        ([key]) => !workedOut.includes(key)
      )
    )

    const currentOrgans = tableOf(organsDraft.values, "organs")

    const removed = currentOrgans.find(({ id }) => id === "ORG-01")!

    // Without its ID, so the save gives it a new one.
    const org01Body = Object.fromEntries(
      Object.entries(removed).filter(([key]) => key !== "id")
    )

    const draftWithoutOrg01: JsonObject = {
      ...editableOrgans,
      // Replace ORG-01 with a new organ carrying its functions so 02B stays valid on
      // its own checks while ORG-01 (named by 02C requirements) is gone.
      organs: [
        ...currentOrgans.filter(({ id }) => id !== "ORG-01"),
        { ...org01Body, name: "Replaced Feed Unit" },
      ],
    }

    await saveScreen({
      ctx: ctx(efua),
      input: {
        projectId,
        toolId: ORGANS,
        values: draftWithoutOrg01,
        expectedUpdatedAt: organsDraft.screen.record!.updatedAt,
      },
    })

    // While 02B is open for a change, P7.1 shows version 1 and "Being changed", and the
    // draft NEVER reaches the screen, checks, PDF or export!
    const whileOpen = await readShownScreen({
      ctx: ctx(efua),
      input: { projectId, toolId: PARITY_INDEX },
    })

    expect(tableOf(whileOpen!.worked, "deliverables")[1]).toMatchObject({
      version: "1",
      status: BEING_CHANGED,
    })
    expect(tableOf(whileOpen!.worked, "audits")[1]).toMatchObject({
      id: "QA-02",
      brokenLinks: NONE,
      result: PASS,
    })

    const phaseWhileOpen = await readPhase({
      ctx: ctx(efua),
      input: { projectId, workbook: "02G" },
    })

    expect(
      phaseWhileOpen.checks.find(({ id }) => id === "G-7.1")
    ).toMatchObject({
      found: "5 of 6",
      problem: "Not verified: P2.",
    })
    expect(
      phaseWhileOpen.checks.find(({ id }) => id === "G-7.3")
    ).toMatchObject({
      found: "4 of 5",
      problem: "Not passed: QA-05.",
    })

    const pdfWhileOpen = await screenContent({
      ctx: ctx(efua),
      input: { recordId: whileOpen!.recordId! },
    })

    const pdfJson = JSON.stringify(pdfWhileOpen.content.sections)

    expect(pdfJson).toContain(BEING_CHANGED)
    expect(pdfJson).not.toContain("Gone: ORG-01")

    const exportedWhileOpen = await screenDataOf({
      ctx: ctx(efua),
      input: { recordId: whileOpen!.recordId! },
    })

    expect(
      tableOf(exportedWhileOpen.data.worked_out, "deliverables")[1]
    ).toMatchObject({ version: "1", status: BEING_CHANGED })
    expect(
      tableOf(exportedWhileOpen.data.worked_out, "audits")[1]
    ).toMatchObject({ brokenLinks: NONE, result: PASS })

    // Now tick 02B's release list, sign, submit and approve 02B version 2 (with ORG-01 removed!).
    const p2BeforeTick = await readPhase({
      ctx: ctx(efua),
      input: { projectId, workbook: "02B" },
    })

    for (const { id: item } of p2BeforeTick.releases) {
      await tickRelease({
        ctx: ctx(efua),
        input: { projectId, workbook: "02B", item, isChecked: true },
      })
    }

    const p2View = await readPhase({
      ctx: ctx(efua),
      input: { projectId, workbook: "02B" },
    })

    expect(p2View.checks.filter(({ problem }) => problem)).toEqual([])
    expect(p2View.screens.filter(({ wrong }) => wrong > 0)).toEqual([])
    expect(p2View.isComplete).toBe(true)

    for (const role of ["PL", "DE", "AN"] as const) {
      await signPhase({
        ctx: ctx(efua),
        input: {
          projectId,
          workbook: "02B",
          role,
          version: p2View.version,
          comment: "",
        },
      })
    }

    await submitPhase({
      ctx: ctx(efua),
      input: { projectId, workbook: "02B" },
    })

    const p2Waiting = await readPhase({
      ctx: ctx(supervisor),
      input: { projectId, workbook: "02B" },
    })

    await approvePhase({
      ctx: ctx(supervisor),
      input: {
        projectId,
        workbook: "02B",
        submissionId: p2Waiting.waitingId!,
      },
    })

    // 02G is marked because `02B-P4.4-4.5 organs` is listed under `uses`.
    const marks = await openMarksOf(database, projectId)

    expect(
      marks.some(
        ({ workbook, changedIn }) => workbook === "02G" && changedIn === "02B"
      )
    ).toBe(true)

    // QA-02 now fails and names both ORG-01 and the requirement that names it.
    const afterApproval = await readShownScreen({
      ctx: ctx(efua),
      input: { projectId, toolId: PARITY_INDEX },
    })

    expect(tableOf(afterApproval!.worked, "deliverables")[1]).toMatchObject({
      version: "2",
      status: VERIFIED,
    })

    const qa02 = tableOf(afterApproval!.worked, "audits")[1]!

    expect(qa02.result).toBe(FAIL)
    expect(String(qa02.brokenLinks)).toMatch(/Gone: ORG-01, named by RQN-/)

    const phaseAfter = await readPhase({
      ctx: ctx(efua),
      input: { projectId, workbook: "02G" },
    })

    expect(
      phaseAfter.checks.find(({ id }) => id === "G-7.3")?.problem
    ).toContain("QA-02")
  })

  it("keeps winner, design checks, QA-01 and G-7.2 unchanged when limits are lowered after approval", async () => {
    await seed(testDatabaseUrl(), withSamples([closingSample]))

    const projectId = await projectIdOf(CLOSING_PROJECT)
    const efua = await personId(closingLead.email)
    const supervisor = await personId("supervisor.cl3@university.example")

    await changeLimit({
      ctx: ctx(supervisor),
      input: {
        projectId,
        limit: "budget_cap",
        value: "100",
        reason: "Tightened late",
      },
    })
    await changeLimit({
      ctx: ctx(supervisor),
      input: {
        projectId,
        limit: "max_dry_mass",
        value: "10",
        reason: "Tightened late",
      },
    })

    const shown = await readShownScreen({
      ctx: ctx(efua),
      input: { projectId, toolId: PARITY_INDEX },
    })

    expect(
      tableOf(shown!.worked, "specifications").find(({ id }) => id === "DS-015")
    ).toMatchObject({ shownBy: "DFM-04 Pass", state: SHOWN })
    expect(tableOf(shown!.worked, "audits")[0]).toMatchObject({
      id: "QA-01",
      brokenLinks: NONE,
      result: PASS,
    })

    const phase = await readPhase({
      ctx: ctx(efua),
      input: { projectId, workbook: "02G" },
    })

    expect(phase.checks.find(({ id }) => id === "G-7.2")).toMatchObject({
      found: "22 of 23",
      problem: "To explain: DS-021.",
    })
  })

  it("handles a thesis-only pass on P6 and lets all three parity checks pass once explained", async () => {
    await seed(testDatabaseUrl(), withSamples([thesisSample]))

    const projectId = await projectIdOf(THESIS_PROJECT)
    const yaa = await personId(thesisLead.email)

    const initial = await readShownScreen({
      ctx: ctx(yaa),
      input: { projectId, toolId: PARITY_INDEX },
    })

    expect(tableOf(initial!.worked, "deliverables")[5]).toMatchObject({
      version: "1",
      status: "Verified, thesis only",
    })
    expect(
      tableOf(initial!.worked, "specifications").find(
        ({ id }) => id === "DS-023"
      )
    ).toMatchObject({
      shownBy: "TST-06 Fail",
      state: NOT_MET,
    })
    expect(tableOf(initial!.worked, "audits")[4]).toMatchObject({
      id: "QA-05",
      brokenLinks: NONE,
      openPoints: "Still open: ECO-P6-01.",
    })

    // Fill P7.1 explaining all specs that need text and naming ORG-08, MM-4 and ECO-P6-01.
    const specs = tableOf(initial!.worked, "specifications").map(({ id }) => ({
      id,
      otherwise: "Verified in design pack.",
    }))

    await saveScreen({
      ctx: ctx(yaa),
      input: {
        projectId,
        toolId: PARITY_INDEX,
        values: {
          specifications: specs,
          audits: tableOf(sampleParityValues(), "audits").map((row) =>
            row.id === "QA-05"
              ? {
                  ...row,
                  explanation:
                    "ECO-P6-01 stays open under the thesis-only pass and is noted in limitations.",
                }
              : row
          ),
        },
      },
    })

    const settled = await readShownScreen({
      ctx: ctx(yaa),
      input: { projectId, toolId: PARITY_INDEX },
    })

    expect(settled!.worked.parity).toBe("100% parity verified")

    const phase = await readPhase({
      ctx: ctx(yaa),
      input: { projectId, workbook: "02G" },
    })

    expect(
      phase.checks.slice(0, 3).map(({ id, found, problem }) => ({
        id,
        found,
        problem,
      }))
    ).toEqual([
      { id: "G-7.1", found: "6 of 6", problem: undefined },
      { id: "G-7.2", found: "23 of 23", problem: undefined },
      { id: "G-7.3", found: "5 of 5", problem: undefined },
    ])
  })

  it("still lets the supervisor give final approval on Cassava Grater with Foot Pedal", async () => {
    await seed(testDatabaseUrl(), withSamples([finalApprovalSample]))

    const projectId = await projectIdOf(FOOT_PEDAL_PROJECT)
    const supervisor = await personId("supervisor.cl3@university.example")

    const before = await readPhase({
      ctx: ctx(supervisor),
      input: { projectId, workbook: "02G" },
    })

    expect(before.state).toBe("in_review")
    expect(before.may.approve).toBe(true)

    await approvePhase({
      ctx: ctx(supervisor),
      input: {
        projectId,
        workbook: "02G",
        submissionId: before.waitingId!,
      },
    })

    const [after] = await database
      .select({ status: projects.status })
      .from(projects)
      .where(eq(projects.id, projectId))

    expect(after?.status).toBe("completed")
  })
})
