import { addComment } from "@imhogen/engine/comments/comments"
import type { JsonObject } from "@imhogen/engine/db/schema"
import { isEngineError } from "@imhogen/engine/errors"
import {
  FileNotFoundError,
  fileContentFor,
  fileLinkFor,
} from "@imhogen/engine/files/files"
import type { Storages } from "@imhogen/engine/files/storage"
import { withoutInherited } from "@imhogen/engine/records/inherited"
import { currentRecordId } from "@imhogen/engine/records/screen"
import { listTools } from "@imhogen/engine/tools/registry"
import { servesTrack } from "@imhogen/engine/workflow/tracks"
import { and, eq, isNull } from "drizzle-orm"
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest"

import {
  auditLog,
  emailLog,
  files,
  notifications,
  people,
  phaseChangeRequests,
  phaseSubmissions,
  projectClients,
  projectDetails,
  projectInvitations,
  projectPhases,
  projects,
  toolRecords,
  workspaces,
} from "@/db/schema"
import {
  resetTestData,
  restoreSystemPerson,
  testDatabaseUrl,
} from "@/db/testing"
import { clientApprovedLine, clientPhaseSubtitle } from "@/lib/client-portal"
import { FINISHED_MACHINES } from "@/lib/placed-machines"
import { routes, type ServiceTrack } from "@/lib/project-routes"
import {
  CONCEPT_SYNTHESIS,
  DESIGN_BRIEF,
  MASTER_SPEC,
  SPACE_SLP,
} from "@/lib/tool-id"
import "@/lib/tools"
import { withSamples } from "@/scripts/db/all-samples"
import {
  finalApprovalSample,
  FINISHED_PROJECT,
} from "@/scripts/db/samples/rdp-410"
import {
  akuaBoateng,
  CLIENT_PORTAL_PROJECT,
  clientPortalSample,
  kwabenaDarko,
} from "@/scripts/db/samples/rdp-470"
import { seed } from "@/scripts/db/seed-users"
import { screenPdf } from "@/server/pdf/screen-pdf"
import { thesisPdf } from "@/server/pdf/thesis-pdf"
import { approvePhase } from "@/server/phases/decide-phase"
import { readPhase } from "@/server/phases/read-phase"
import { saveScreen } from "@/server/phases/save-screen"
import { readShownScreen } from "@/server/phases/shown-screen"
import { signPhase, tickRelease } from "@/server/phases/sign-phase"
import { submitPhase } from "@/server/phases/submit-phase"
import { acceptInvitation } from "@/server/projects/answer-invitation"
import { closeProject } from "@/server/projects/close-project"
import { inviteObserver } from "@/server/projects/invite"
import { createWorld, NOW } from "@/server/projects/testing"
import { readThesis } from "@/server/thesis/read-thesis"
import { WATERMARK } from "@/server/workspaces/watermark"

import {
  clientScreenPdf,
  clientScreenPdfContent,
  clientThesisPdf,
  clientThesisPdfContent,
} from "./client-pdf"
import {
  clientScreenFile,
  readClientPhase,
  readClientScreen,
} from "./read-client-work"
import { readClientProject } from "./read-shared"
import { removeClient } from "./remove-client"

vi.setConfig({ testTimeout: 120_000, hookTimeout: 120_000 })

const world = createWorld()

const { database, ctx } = world

const fakeStorage: Storages = {
  seed: {
    signedLink: async (key) => `/seed-files/${key}`,
    read: async () => Buffer.from("seed-bytes"),
    write: async () => "seed-key",
    remove: async () => {},
  },
  uploadthing: {
    signedLink: async (key) => `https://storage.example/${key}`,
    read: async () => Buffer.from("uploaded-bytes"),
    write: async () => "uploaded-key",
    remove: async () => {},
  },
}

async function expectNotFound(run: Promise<unknown>) {
  await expect(run).rejects.toSatisfy((error) =>
    isEngineError(error, "NOT_FOUND")
  )
}

async function personIdOf(email: string) {
  const [row] = await database
    .select({ id: people.id })
    .from(people)
    .where(eq(people.email, email))

  return row!.id
}

async function projectByCode(code: string) {
  const [row] = await database
    .select()
    .from(projects)
    .where(eq(projects.requestId, code))

  return row!
}

afterAll(async () => {
  await database.pool.end()
})

describe("pure client formatting helpers", () => {
  it("formats phase subtitles and screen approval lines", () => {
    expect(
      clientPhaseSubtitle({
        state: "approved",
        version: 1,
        approvedOn: "2027-01-11",
        approvedBy: "Dr. K. Mensah-Bonsu",
      })
    ).toBe("Approved, version 1, 11 Jan 2027, Dr. K. Mensah-Bonsu")

    expect(
      clientPhaseSubtitle({
        state: "approved_thesis_only",
        version: 2,
        approvedOn: "2027-02-03",
        approvedBy: "Dr. K. Mensah-Bonsu",
      })
    ).toBe("Approved, thesis only, version 2, 3 Feb 2027, Dr. K. Mensah-Bonsu")

    expect(
      clientApprovedLine({
        version: 1,
        approvedOn: "2027-01-11",
        isThesisOnly: false,
      })
    ).toBe("Approved 11 Jan 2027, version 1")

    expect(
      clientApprovedLine({
        version: 1,
        approvedOn: "2027-01-11",
        isThesisOnly: true,
      })
    ).toBe("Approved 11 Jan 2027, version 1, thesis only")
  })
})

describe("client reading approved phases, screens, files, PDFs and thesis", () => {
  beforeEach(async () => {
    await resetTestData(database)
    await restoreSystemPerson(database)
  })

  it("reads approved v1 while P1 is open for change, resolves cross-phase words from approved answers, isolates files, blocks leaks, updates on v2, supports thesis download on finished project, enforces watermark and cuts off access on removal", async () => {
    await seed(
      testDatabaseUrl(),
      withSamples([finalApprovalSample, clientPortalSample])
    )

    const project = await projectByCode(CLIENT_PORTAL_PROJECT)
    const finished = await projectByCode(FINISHED_PROJECT)
    const clientId = await personIdOf(kwabenaDarko.email)
    const leaderId = await personIdOf(akuaBoateng.email)
    const supervisorId = await personIdOf("supervisor.cl3@university.example")

    const clientCtx = ctx(clientId)
    const leaderCtx = ctx(leaderId)
    const supervisorCtx = ctx(supervisorId)

    // Add an observer to test team access refusal on client endpoints.
    const observerEmail = "obs.rdp471@example.com"
    const observerId = await world.addPerson("Ama Observer", observerEmail, "lecturer")

    await inviteObserver({
      ctx: leaderCtx,
      input: {
        projectId: project.id,
        name: "Ama Observer",
        email: observerEmail,
        kind: "observer",
      },
    })

    const [obsInvite] = await database
      .select({ id: projectInvitations.id })
      .from(projectInvitations)
      .where(
        and(
          eq(projectInvitations.projectId, project.id),
          eq(projectInvitations.email, observerEmail)
        )
      )

    await acceptInvitation({
      ctx: ctx(observerId),
      input: { invitationId: obsInvite!.id },
    })

    // 1. Client's project page: P1 and P2 openable, P3..P7 not, no thesis button yet.
    const overview = await readClientProject({
      ctx: clientCtx,
      input: { projectId: project.id },
    })

    expect(overview.hasThesis).toBe(false)
    expect(
      overview.phases.map(({ workbook, canOpen }) => [workbook, canOpen])
    ).toEqual([
      ["02A", true],
      ["02B", true],
      ["02C", false],
      ["02D", false],
      ["02E", false],
      ["02F", false],
      ["02G", false],
    ])

    // 2. Approved phase page lists approved screens in order.
    const p1 = await readClientPhase({
      ctx: clientCtx,
      input: { projectId: project.id, workbook: "02A" },
    })

    expect(p1.project.title).toBe("Cassava Grater for Akuafo Foods")
    expect(p1.phase).toMatchObject({
      workbook: "02A",
      name: "P1 Brief and specifications",
      state: "approved",
      version: 1,
      approvedBy: "Dr. K. Mensah-Bonsu",
    })
    expect(p1.screens[0]).toMatchObject({ toolId: DESIGN_BRIEF })
    expect(p1.screens.length).toBeGreaterThanOrEqual(6)

    // Unapproved phase (P3), last phase (P7), unknown workbook -> Page not found.
    await expectNotFound(
      readClientPhase({
        ctx: clientCtx,
        input: { projectId: project.id, workbook: "02C" },
      })
    )
    await expectNotFound(
      readClientPhase({
        ctx: clientCtx,
        input: { projectId: project.id, workbook: "02G" },
      })
    )
    await expectNotFound(
      readClientPhase({
        ctx: clientCtx,
        input: { projectId: project.id, workbook: "NOPE" },
      })
    )
    await expectNotFound(
      readClientScreen({
        ctx: clientCtx,
        input: { projectId: project.id, toolId: "02C-P3.1" },
      })
    )
    await expectNotFound(
      readClientScreen({
        ctx: clientCtx,
        input: { projectId: project.id, toolId: "02G-CH-01" },
      })
    )

    // 3. P1.1 shows approved >=150 kg/hr v1 to client while team sees draft >=180 kg/hr.
    const clientBrief = await readClientScreen({
      ctx: clientCtx,
      input: { projectId: project.id, toolId: DESIGN_BRIEF },
    })

    const teamBrief = await readShownScreen({
      ctx: leaderCtx,
      input: { projectId: project.id, toolId: DESIGN_BRIEF },
    })

    expect(String(clientBrief.values.primaryObjective)).toContain(">=150 kg/hr")
    expect(String(clientBrief.values.primaryObjective)).not.toContain(
      ">=180 kg/hr"
    )
    expect(clientBrief.phase.version).toBe(1)
    expect(String(teamBrief?.values.primaryObjective)).toContain(">=180 kg/hr")

    // 4. Put distinct canaries in comment, review, change reason, and P1.6 draft.
    const CANARY_COMMENT = "CANARY_COMMENT_991"
    const CANARY_REVIEW = "CANARY_REVIEW_992"
    const CANARY_CHANGE = "CANARY_CHANGE_993"
    const CANARY_DRAFT_SPEC = "CANARY_DRAFT_SPEC_994"

    const briefRecordId = (await currentRecordId(
      database,
      project.id,
      DESIGN_BRIEF
    ))!

    await addComment({
      ctx: leaderCtx,
      input: { recordId: briefRecordId, body: CANARY_COMMENT },
    })

    await database.insert(phaseSubmissions).values({
      projectId: project.id,
      workbook: "02A",
      submittedBy: leaderId,
      submittedAt: new Date("2026-12-01T09:00:00Z"),
      decision: "sent_back",
      comment: CANARY_REVIEW,
      decidedBy: supervisorId,
      decidedAt: new Date("2026-12-02T09:00:00Z"),
      checkResults: [],
      limitValues: {},
    })

    await database
      .update(phaseChangeRequests)
      .set({ reason: CANARY_CHANGE })
      .where(
        and(
          eq(phaseChangeRequests.projectId, project.id),
          eq(phaseChangeRequests.workbook, "02A")
        )
      )

    // Edit P1.6 Master Design Spec draft so DS-001 has a draft-only description.
    const specRecordId = (await currentRecordId(
      database,
      project.id,
      MASTER_SPEC
    ))!

    const [specRecord] = await database
      .select({ payload: toolRecords.payload, updatedAt: toolRecords.updatedAt })
      .from(toolRecords)
      .where(eq(toolRecords.id, specRecordId))

    // SAFETY: MASTER_SPEC stores specifications as a table of row objects.
    const specRows = (specRecord!.payload.specifications as JsonObject[]).map(
      (row, index) =>
        index === 0 ? { ...row, parameter: CANARY_DRAFT_SPEC } : row
    )

    const editableSpec = Object.fromEntries(
      Object.entries(withoutInherited(MASTER_SPEC, specRecord!.payload)).filter(
        ([key]) => key !== "lastSpecification" && key !== "lastConflict"
      )
    )

    await saveScreen({
      ctx: leaderCtx,
      input: {
        projectId: project.id,
        toolId: MASTER_SPEC,
        values: {
          ...editableSpec,
          specifications: specRows,
        },
        expectedUpdatedAt: specRecord!.updatedAt,
      },
    })

    // Check P2 screen (CONCEPT_SYNTHESIS) that picks P1.6 specifications:
    // its options must come from P1.6's approved v1 words, NEVER the draft canary!
    const clientSynthesis = await readClientScreen({
      ctx: clientCtx,
      input: { projectId: project.id, toolId: CONCEPT_SYNTHESIS },
    })

    const synthJson = JSON.stringify(clientSynthesis)

    expect(synthJson).not.toContain(CANARY_DRAFT_SPEC)
    expect(synthJson).toContain("DS-001:")

    // 5. Files: approved drawing opens with no-store; draft-only file is Page not found.
    // SAFETY: contextDiagram is a validated drawing field seeded with scene & image.
    const approvedDrawing = clientBrief.values.contextDiagram as {
      image: string
      scene: string
    }

    expect(approvedDrawing.image).toMatch(/^file:/)

    const [draftOnlyFile] = await database
      .insert(files)
      .values({
        storage: "uploadthing",
        key: "draft-only-drawing.png",
        name: "draft-only-drawing.png",
        size: 123,
        contentType: "image/png",
        uploadedBy: leaderId,
        projectId: project.id,
      })
      .returning({ id: files.id })

    const draftFileRef = `file:${draftOnlyFile!.id}`

    const [briefDraft] = await database
      .select({ payload: toolRecords.payload, updatedAt: toolRecords.updatedAt })
      .from(toolRecords)
      .where(eq(toolRecords.id, briefRecordId))

    await saveScreen({
      ctx: leaderCtx,
      input: {
        projectId: project.id,
        toolId: DESIGN_BRIEF,
        values: {
          ...withoutInherited(DESIGN_BRIEF, briefDraft!.payload),
          contextDiagram: {
            scene: approvedDrawing.scene,
            image: draftFileRef,
          },
        },
        expectedUpdatedAt: briefDraft!.updatedAt,
      },
    })

    const redirectRes = await clientScreenFile({
      ctx: clientCtx,
      input: {
        projectId: project.id,
        toolId: DESIGN_BRIEF,
        request: new Request(
          `http://localhost/api/shared/${project.id}/files/${DESIGN_BRIEF}?ref=${encodeURIComponent(approvedDrawing.image)}`
        ),
      },
      storage: fakeStorage,
    })

    expect(redirectRes.status).toBe(307)
    expect(redirectRes.headers.get("cache-control")).toBe("private, no-store")

    const contentRes = await clientScreenFile({
      ctx: clientCtx,
      input: {
        projectId: project.id,
        toolId: DESIGN_BRIEF,
        request: new Request(
          `http://localhost/api/shared/${project.id}/files/${DESIGN_BRIEF}?ref=${encodeURIComponent(approvedDrawing.image)}&content=1`
        ),
      },
      storage: fakeStorage,
    })

    expect(contentRes.status).toBe(200)
    expect(contentRes.headers.get("cache-control")).toBe("private, no-store")

    // Draft-only file reference must be refused!
    await expectNotFound(
      clientScreenFile({
        ctx: clientCtx,
        input: {
          projectId: project.id,
          toolId: DESIGN_BRIEF,
          request: new Request(
            `http://localhost/api/shared/${project.id}/files/${DESIGN_BRIEF}?ref=${encodeURIComponent(draftFileRef)}`
          ),
        },
        storage: fakeStorage,
      })
    )

    // Team's file endpoint still refuses the client.
    await expect(
      fileLinkFor(
        database,
        clientId,
        briefRecordId,
        approvedDrawing.image,
        fakeStorage
      )
    ).rejects.toBeInstanceOf(FileNotFoundError)
    await expect(
      fileContentFor(
        database,
        clientId,
        briefRecordId,
        approvedDrawing.image,
        fakeStorage
      )
    ).rejects.toBeInstanceOf(FileNotFoundError)

    // 6. Screen PDF on Studio AI: clean, approved answers, only Project ID / Version / Approved on.
    const pdfData = await clientScreenPdfContent({
      ctx: clientCtx,
      input: { projectId: project.id, toolId: DESIGN_BRIEF },
      now: NOW,
      storage: fakeStorage,
    })

    expect(pdfData.look.watermark).toBeUndefined()
    expect(pdfData.content.line).toContain(project.name)
    expect(pdfData.content.line).toContain(project.requestId)
    expect(pdfData.content.line).toContain("P1 Brief and specifications")
    expect(pdfData.content.facts.map(({ label }) => label)).toEqual([
      "Project ID",
      "Version",
      "Approved on",
    ])
    expect(pdfData.content.facts[0]?.value).toBe(project.requestId)
    expect(pdfData.content.facts[1]?.value).toBe("1")

    const rendered = await clientScreenPdf({
      ctx: clientCtx,
      input: { projectId: project.id, toolId: DESIGN_BRIEF },
      now: NOW,
      storage: fakeStorage,
    })

    expect(rendered.content.subarray(0, 5).toString("utf8")).toBe("%PDF-")

    // Canary / no-leak check across all client data & PDF content.
    const allClientJson = JSON.stringify({
      overview,
      p1,
      clientBrief,
      clientSynthesis,
      pdfContent: pdfData.content,
    })

    for (const secret of [
      CANARY_COMMENT,
      CANARY_REVIEW,
      CANARY_CHANGE,
      CANARY_DRAFT_SPEC,
      akuaBoateng.email,
      "supervisor.cl3@university.example",
      briefRecordId,
      specRecordId,
      draftFileRef,
      ">=180 kg/hr",
    ]) {
      expect(allClientJson).not.toContain(secret)
    }

    // 7. Re-submitting and approving P1 as version 2 updates what the client reads,
    //    and an older-version-only file becomes Page not found!
    const beforeP1Resubmit = await readPhase({
      ctx: leaderCtx,
      input: { projectId: project.id, workbook: "02A" },
    })

    for (const { id: item, isChecked } of beforeP1Resubmit.releases) {
      if (!isChecked) {
        await tickRelease({
          ctx: leaderCtx,
          input: {
            projectId: project.id,
            workbook: "02A",
            item,
            isChecked: true,
          },
        })
      }
    }

    const readyToSign = await readPhase({
      ctx: leaderCtx,
      input: { projectId: project.id, workbook: "02A" },
    })

    for (const role of ["PL", "DE", "AN"] as const) {
      await signPhase({
        ctx: leaderCtx,
        input: {
          projectId: project.id,
          workbook: "02A",
          role,
          version: readyToSign.version,
          comment: "",
        },
      })
    }

    await submitPhase({
      ctx: leaderCtx,
      input: { projectId: project.id, workbook: "02A" },
    })

    const [pendingSub] = await database
      .select({ id: phaseSubmissions.id })
      .from(phaseSubmissions)
      .where(
        and(
          eq(phaseSubmissions.projectId, project.id),
          eq(phaseSubmissions.workbook, "02A"),
          isNull(phaseSubmissions.decision)
        )
      )

    await approvePhase({
      ctx: supervisorCtx,
      input: {
        projectId: project.id,
        workbook: "02A",
        submissionId: pendingSub!.id,
      },
    })

    const clientBriefV2 = await readClientScreen({
      ctx: clientCtx,
      input: { projectId: project.id, toolId: DESIGN_BRIEF },
    })

    expect(clientBriefV2.phase.version).toBe(2)
    expect(String(clientBriefV2.values.primaryObjective)).toContain(
      ">=180 kg/hr"
    )

    // Now the old v1 image is no longer in v2, so it must be Page not found,
    // while the v2 image (draftFileRef) now opens!
    await expectNotFound(
      clientScreenFile({
        ctx: clientCtx,
        input: {
          projectId: project.id,
          toolId: DESIGN_BRIEF,
          request: new Request(
            `http://localhost/api/shared/${project.id}/files/${DESIGN_BRIEF}?ref=${encodeURIComponent(approvedDrawing.image)}`
          ),
        },
        storage: fakeStorage,
      })
    )

    const v2FileRes = await clientScreenFile({
      ctx: clientCtx,
      input: {
        projectId: project.id,
        toolId: DESIGN_BRIEF,
        request: new Request(
          `http://localhost/api/shared/${project.id}/files/${DESIGN_BRIEF}?ref=${encodeURIComponent(draftFileRef)}`
        ),
      },
      storage: fakeStorage,
    })

    expect(v2FileRes.status).toBe(307)

    // 8. After Studio AI plan ends, client keeps reading and screen PDF gets watermark.
    const [ws] = await database
      .select({ id: workspaces.id })
      .from(workspaces)
      .where(eq(workspaces.name, "Grater Client Studio 2026"))

    await database
      .update(workspaces)
      .set({ planEndsOn: "2020-01-01" })
      .where(eq(workspaces.id, ws!.id))

    const afterEndPdf = await clientScreenPdfContent({
      ctx: clientCtx,
      input: { projectId: project.id, toolId: DESIGN_BRIEF },
      now: NOW,
      storage: fakeStorage,
    })

    expect(afterEndPdf.look.watermark).toBe(WATERMARK)

    // 9. Thesis PDF: refused before final approval, works on finished project!
    await expectNotFound(
      clientThesisPdf({
        ctx: clientCtx,
        input: { projectId: project.id },
        now: NOW,
        storage: fakeStorage,
      })
    )

    const finishedOverview = await readClientProject({
      ctx: clientCtx,
      input: { projectId: finished.id },
    })

    expect(finishedOverview.hasThesis).toBe(true)
    expect(finishedOverview.phases.at(-1)?.canOpen).toBe(false)

    await expectNotFound(
      readClientPhase({
        ctx: clientCtx,
        input: { projectId: finished.id, workbook: "02G" },
      })
    )

    const thesisData = await clientThesisPdfContent({
      ctx: clientCtx,
      input: { projectId: finished.id },
      now: NOW,
      storage: fakeStorage,
    })

    expect(thesisData.content.titleSheet?.title).toBe(finished.name)
    expect(
      thesisData.content.titleSheet?.facts.map(({ label }) => label)
    ).toContain("Supervisor")

    const thesisRendered = await clientThesisPdf({
      ctx: clientCtx,
      input: { projectId: finished.id },
      now: NOW,
      storage: fakeStorage,
    })

    expect(thesisRendered.content.subarray(0, 5).toString("utf8")).toBe("%PDF-")

    // 10. Reading & downloading writes nothing and notifies nobody.
    const auditBefore = (await database.select().from(auditLog)).length
    const notifBefore = (await database.select().from(notifications)).length
    const emailBefore = (await database.select().from(emailLog)).length

    await readClientProject({ ctx: clientCtx, input: { projectId: project.id } })
    await readClientPhase({
      ctx: clientCtx,
      input: { projectId: project.id, workbook: "02A" },
    })
    await readClientScreen({
      ctx: clientCtx,
      input: { projectId: project.id, toolId: DESIGN_BRIEF },
    })
    await clientScreenPdfContent({
      ctx: clientCtx,
      input: { projectId: project.id, toolId: DESIGN_BRIEF },
      storage: fakeStorage,
    })

    expect((await database.select().from(auditLog)).length).toBe(auditBefore)
    expect((await database.select().from(notifications)).length).toBe(
      notifBefore
    )
    expect((await database.select().from(emailLog)).length).toBe(emailBefore)

    // 11. Access control: leader, supervisor, observer refused on client endpoints;
    //     client refused on team endpoints and another project.
    for (const nonClient of [leaderCtx, supervisorCtx, ctx(observerId)]) {
      await expectNotFound(
        readClientPhase({
          ctx: nonClient,
          input: { projectId: project.id, workbook: "02A" },
        })
      )
      await expectNotFound(
        readClientScreen({
          ctx: nonClient,
          input: { projectId: project.id, toolId: DESIGN_BRIEF },
        })
      )
      await expectNotFound(
        clientScreenPdf({
          ctx: nonClient,
          input: { projectId: project.id, toolId: DESIGN_BRIEF },
          storage: fakeStorage,
        })
      )
      await expectNotFound(
        clientThesisPdf({
          ctx: nonClient,
          input: { projectId: finished.id },
          storage: fakeStorage,
        })
      )
    }

    await expectNotFound(
      readShownScreen({
        ctx: clientCtx,
        input: { projectId: project.id, toolId: DESIGN_BRIEF },
      })
    )
    await expectNotFound(
      readPhase({
        ctx: clientCtx,
        input: { projectId: project.id, workbook: "02A" },
      })
    )
    await expectNotFound(
      readThesis({ ctx: clientCtx, input: { projectId: finished.id } })
    )
    await expectNotFound(
      screenPdf({
        ctx: clientCtx,
        input: { recordId: briefRecordId },
        storage: fakeStorage,
      })
    )
    await expectNotFound(
      thesisPdf({
        ctx: clientCtx,
        input: { projectId: finished.id },
        storage: fakeStorage,
      })
    )

    // Closed project can still be read by client.
    await closeProject({
      ctx: leaderCtx,
      input: { projectId: project.id, reason: "Finished sponsor review" },
    })

    const closedScreen = await readClientScreen({
      ctx: clientCtx,
      input: { projectId: project.id, toolId: DESIGN_BRIEF },
    })

    expect(closedScreen.phase.version).toBe(2)

    // 12. Removing the client cuts off access to everything at once.
    await removeClient({
      ctx: leaderCtx,
      input: { projectId: project.id, personId: clientId },
    })

    await expectNotFound(
      readClientPhase({
        ctx: clientCtx,
        input: { projectId: project.id, workbook: "02A" },
      })
    )
    await expectNotFound(
      readClientScreen({
        ctx: clientCtx,
        input: { projectId: project.id, toolId: DESIGN_BRIEF },
      })
    )
    await expectNotFound(
      clientScreenFile({
        ctx: clientCtx,
        input: {
          projectId: project.id,
          toolId: DESIGN_BRIEF,
          request: new Request(
            `http://localhost/api/shared/${project.id}/files/${DESIGN_BRIEF}?ref=${encodeURIComponent(draftFileRef)}`
          ),
        },
        storage: fakeStorage,
      })
    )
    await expectNotFound(
      clientScreenPdf({
        ctx: clientCtx,
        input: { projectId: project.id, toolId: DESIGN_BRIEF },
        storage: fakeStorage,
      })
    )
  })

  it("opens every registered screen of every phase before the last across all four routes without error or reading a draft, and omits linked-project tables and unstarted screens", async () => {
    const tracks: ServiceTrack[] = ["AC-PD", "AC-PR-A", "AC-PR-B", "AC-RD"]

    const clientId = await world.addPerson(
      "Route Client",
      "route.client@example.com"
    )

    const leadId = await world.addPerson(
      "Route Lead",
      "route.lead@example.com",
      "student"
    )

    const workspaceId = await world.addWorkspace(leadId, "Route Studio")

    for (const [index, track] of tracks.entries()) {
      const [project] = await database
        .insert(projects)
        .values({
          requestId: `IGA-2026-99${index}`,
          name: `Project ${track}`,
          serviceTrack: track,
          status: "active",
        })
        .returning()

      await database.insert(projectDetails).values({
        projectId: project!.id,
        workspaceId,
        problemStatement: "Test every screen across every route.",
        academicLevel: "final_year_capstone",
        defenceDate: "2027-05-01",
        durationWeeks: 16,
        output: "machine",
        researchFirst: false,
        teamKind: "independent",
      })

      await database.insert(projectClients).values({
        projectId: project!.id,
        personId: clientId,
      })

      const beforeLast = routes[track].phases.slice(0, -1)

      for (const phase of beforeLast) {
        await database.insert(projectPhases).values({
          projectId: project!.id,
          workbook: phase.workbook,
          state: "approved",
          version: 1,
          openedAt: NOW,
          approvedAt: NOW,
        })

        const tools = listTools({ workbook: phase.workbook }).filter((tool) =>
          servesTrack(tool, track)
        )

        for (const tool of tools) {
          const payload: JsonObject =
            tool.id === SPACE_SLP
              ? {
                  [FINISHED_MACHINES]: [
                    {
                      machine: "EQ-99",
                      sizeUsed: "Finished machine",
                      zone: "Z-01",
                      count: 1,
                    },
                  ],
                }
              : {}

          await database.insert(toolRecords).values({
            projectId: project!.id,
            toolId: tool.id,
            cycle: 1,
            state: "locked",
            payload,
          })
        }
      }

      // Open every registered screen of every phase before the last.
      for (const phase of beforeLast) {
        const shownPhase = await readClientPhase({
          ctx: ctx(clientId),
          input: { projectId: project!.id, workbook: phase.workbook },
        })

        const expectedTools = listTools({ workbook: phase.workbook }).filter(
          (tool) => servesTrack(tool, track)
        )

        expect(shownPhase.screens.map(({ toolId }) => toolId)).toEqual(
          expectedTools.map(({ id }) => id)
        )

        for (const tool of expectedTools) {
          const screen = await readClientScreen({
            ctx: ctx(clientId),
            input: { projectId: project!.id, toolId: tool.id },
          })

          expect(screen.tool.id).toBe(tool.id)

          if (tool.id === SPACE_SLP) {
            expect(screen.tool.fields.map(({ key }) => key)).not.toContain(
              FINISHED_MACHINES
            )
            expect(screen.values).not.toHaveProperty(FINISHED_MACHINES)
          }
        }
      }

      // Verify an unstarted screen in an approved phase is omitted from the list
      // and refused at its address.
      const firstPhase = beforeLast[0]!

      const firstTool = listTools({ workbook: firstPhase.workbook }).find((t) =>
        servesTrack(t, track)
      )!

      await database
        .delete(toolRecords)
        .where(
          and(
            eq(toolRecords.projectId, project!.id),
            eq(toolRecords.toolId, firstTool.id)
          )
        )

      const withoutFirst = await readClientPhase({
        ctx: ctx(clientId),
        input: { projectId: project!.id, workbook: firstPhase.workbook },
      })

      expect(withoutFirst.screens.map(({ toolId }) => toolId)).not.toContain(
        firstTool.id
      )
      await expectNotFound(
        readClientScreen({
          ctx: ctx(clientId),
          input: { projectId: project!.id, toolId: firstTool.id },
        })
      )
    }
  })
})
