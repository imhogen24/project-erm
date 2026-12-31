import type { JsonObject } from "@imhogen/engine/db/schema"
import { createFakeTransport } from "@imhogen/engine/email"
import { fileReference } from "@imhogen/engine/fields/file-reference"
import {
  seedFiles,
  type FileStorage,
  type Storages,
} from "@imhogen/engine/files/storage"
import { TooManyDownloadsError } from "@imhogen/engine/pdf/attached-files"
import { readPdf } from "@imhogen/engine/testing/read-pdf"
import { samplePdf } from "@imhogen/engine/testing/sample-files"
import { and, eq } from "drizzle-orm"
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest"

import type { PhaseState } from "@/db/project-lists"
import {
  files,
  meetingMinutes,
  phaseSubmissions,
  projectEmailFiles,
  projectPhases,
  projects,
  toolRecords,
} from "@/db/schema"
import type { Workbook } from "@/db/workbook-list"
import {
  attachmentMessages,
  MOST_EMAIL_PDF_BYTES,
  type EmailPick,
} from "@/lib/project-emails/attachments"
import { emailMessages } from "@/lib/project-emails/rules"
import { DESIGN_BRIEF, EDDMS_QA, MASTER_SPEC, shownToolId } from "@/lib/tool-id"
import { thesisPdf } from "@/server/pdf/thesis-pdf"
import { refused } from "@/server/phases/testing"
import { NOW } from "@/server/projects/testing"

import { listAttachable, THESIS_TARGET_ID } from "./attachable"
import { copyEmail, readEmailFile } from "./files"
import { sendProjectEmail, tryEmailAgain } from "./send-email"
import { COMPLETE, createEmailWorld, failing, type EmailTeam } from "./testing"
import { saveEmail } from "./write-email"

vi.setConfig({ testTimeout: 60_000, hookTimeout: 60_000 })

// Real registered Academy screen whose drawings table holds uploaded PDFs and pictures.
const UPLOAD_TOOL = EDDMS_QA

const drawingsPayload = (fileIds: readonly string[]): JsonObject => ({
  drawings: fileIds.map((id) => ({ file: fileReference(id) })),
})

const world = createEmailWorld()

const { database } = world

let team: EmailTeam

type MemoryStore = {
  files: Map<string, Buffer>
  storage: Storages
  failWriteAt?: number
  failReadKey?: string
  readError?: Error
}

function makeMemoryStorage(): MemoryStore {
  const store = new Map<string, Buffer>()
  let writes = 0

  const state: Omit<MemoryStore, "storage"> = {
    files: store,
  }

  const r2: FileStorage = {
    async signedLink(key) {
      return `https://files.example/${key}`
    },
    async read(key) {
      if (state.failReadKey === key) {
        throw state.readError ?? new Error("Storage read failed")
      }

      const bytes = store.get(key)

      if (!bytes) {
        throw new Error(`Missing key ${key}`)
      }

      return bytes
    },
    async write(name, _type, bytes) {
      writes += 1

      if (state.failWriteAt === writes) {
        throw new Error("Storage write failed")
      }

      const key = `stored-${writes}-${name}`

      store.set(key, Buffer.from(bytes))

      return key
    },
    async remove(key) {
      store.delete(key)
    },
  }

  return Object.assign(state, { storage: { r2 } })
}

async function putRecord(
  projectId: string,
  toolId: string,
  payload: JsonObject,
  state: "draft" | "submitted" | "locked" = "draft"
) {
  const [existing] = await database
    .select({ id: toolRecords.id })
    .from(toolRecords)
    .where(
      and(eq(toolRecords.projectId, projectId), eq(toolRecords.toolId, toolId))
    )

  if (existing) {
    await database
      .update(toolRecords)
      .set({ payload, state, updatedAt: NOW })
      .where(eq(toolRecords.id, existing.id))

    return existing.id
  }

  const [row] = await database
    .insert(toolRecords)
    .values({
      projectId,
      toolId,
      cycle: 1,
      state,
      payload,
    })
    .returning({ id: toolRecords.id })

  return row!.id
}

async function putFile(
  projectId: string,
  memory: MemoryStore,
  {
    name,
    contentType = "application/pdf",
    bytes,
  }: { name: string; contentType?: string; bytes: Buffer }
) {
  const key = `upload-${crypto.randomUUID()}`

  memory.files.set(key, bytes)

  const [row] = await database
    .insert(files)
    .values({
      storage: "r2",
      key,
      name,
      size: bytes.length,
      contentType,
      uploadedBy: team.kwaku,
      projectId,
    })
    .returning({ id: files.id })

  return { id: row!.id, key }
}

async function putMinutes(
  projectId: string,
  {
    title,
    state,
    date = "2026-12-18",
  }: { title: string; state: "draft" | "finalized" | "approved"; date?: string }
) {
  const [row] = await database
    .insert(meetingMinutes)
    .values({
      projectId,
      workbook: "02A",
      form: "MIN_TECH_REVIEW",
      state,
      title,
      date,
      createdBy: team.kwaku,
      createdAt: NOW,
      savedAt: NOW,
      ...(state !== "draft" && {
        finalizedBy: team.kwaku,
        finalizedAt: NOW,
      }),
      ...(state === "approved" && {
        approvedBy: team.lecturer,
        approvedAt: NOW,
      }),
    })
    .returning({ id: meetingMinutes.id })

  return row!.id
}

const putPhase = (projectId: string, workbook: Workbook, state: PhaseState) =>
  database
    .insert(projectPhases)
    .values({
      projectId,
      workbook,
      state,
      openedAt: NOW,
      approvedAt: state === "approved" ? NOW : null,
    })
    .onConflictDoUpdate({
      target: [projectPhases.projectId, projectPhases.workbook],
      set: { state, approvedAt: state === "approved" ? NOW : null },
    })

async function attachPicks(
  emailId: string,
  picks: EmailPick[],
  actor = team.kwaku
) {
  const row = await world.rowOf(emailId)

  return saveEmail({
    ctx: world.as(actor),
    input: {
      projectId: team.id,
      emailId,
      values: {
        recipientName: row.recipientName,
        organisation: row.organisation,
        recipientEmail: row.recipientEmail,
        copiesTo: row.copiesTo,
        subject: row.subject,
        message: row.message,
      },
      picks,
      expectedSavedAt: row.savedAt,
    },
    now: NOW,
  })
}

beforeEach(async () => {
  team = await world.begin()
  await putRecord(team.id, DESIGN_BRIEF, {
    projectTitle: "Palm Kernel Sheller",
    problemStatement: "Cracking kernels by hand is slow.",
  })
  await putRecord(team.id, MASTER_SPEC, {
    specifications: [
      {
        id: "DS-001",
        parameter: "Throughput",
        target: "250 kg/hr",
      },
    ],
  })
})

afterAll(async () => {
  await database.pool.end()
})

describe("what can be attached", () => {
  it("lists started screens, uploaded PDFs, finalized/approved minutes and thesis, never drafts, pictures or left-out chapters", async () => {
    const memory = makeMemoryStorage()
    const pdfBytes = await samplePdf([{ text: "Shaft drawing" }])
    const pngBytes = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])

    const uploadedPdf = await putFile(team.id, memory, {
      name: "shaft-drawing.pdf",
      bytes: pdfBytes,
    })

    const uploadedPic = await putFile(team.id, memory, {
      name: "photo.png",
      contentType: "image/png",
      bytes: pngBytes,
    })

    await putPhase(team.id, "02E", "open")
    await putRecord(
      team.id,
      UPLOAD_TOOL,
      drawingsPayload([uploadedPdf.id, uploadedPic.id])
    )

    const draftMin = await putMinutes(team.id, {
      title: "Draft huddle",
      state: "draft",
    })

    const finalMin = await putMinutes(team.id, {
      title: "P1 specification review",
      state: "finalized",
      date: "2026-12-18",
    })

    const approvedMin = await putMinutes(team.id, {
      title: "P1 gate review",
      state: "approved",
      date: "2026-12-20",
    })

    // Before the last phase opens, there is no Thesis heading.
    const before = await listAttachable({
      ctx: world.as(team.kwaku),
      input: { projectId: team.id },
    })

    expect(before.groups.map(({ heading }) => heading)).toEqual([
      "P1 Brief and specifications",
      "P5 Parts list and drawings",
      "Minutes",
    ])

    const p1Items = before.groups[0]!.items
    const p5Items = before.groups[1]!.items

    expect(p1Items.map(({ name }) => name)).toContain("P1.1 Design Brief")
    expect(p1Items.map(({ name }) => name)).toContain("P1.6 Master Design Spec")
    // Unstarted screens are never offered.
    expect(p1Items.map(({ name }) => name)).not.toContain(
      "P1.2 Life Phase Analysis"
    )

    // Under P5, started screens come before uploaded PDFs; pictures are never offered.
    expect(p5Items[0]).toMatchObject({
      kind: "screen",
      targetId: EDDMS_QA,
    })
    expect(p5Items[1]).toMatchObject({
      kind: "upload",
      targetId: uploadedPdf.id,
      name: "shaft-drawing.pdf",
      detail: "P6.3 EDDMS 7-Gate & QA",
    })
    expect(p5Items.map(({ name }) => name)).not.toContain("photo.png")

    // Finalized and approved minutes are offered; draft minutes are not.
    const minuteItems = before.groups[2]!.items

    expect(minuteItems.map(({ targetId }) => targetId)).toEqual([
      approvedMin,
      finalMin,
    ])
    expect(minuteItems.map(({ targetId }) => targetId)).not.toContain(draftMin)
    expect(minuteItems[1]).toMatchObject({
      name: "P1 specification review",
      detail: "18 Dec 2026",
    })

    // Once the last phase opens, Thesis and started chapters appear; left-out chapters do not.
    // On AC-PD, 02G-CH-03 is left out when there is no research (Wait: check which chapter is
    // left out when P2..P6 are skipped vs approved: if P6 (02F) is skipped via thesis-only or
    // CH-08 is left out on thesis-only). Let's open 02G and start CH-02 and CH-09.
    for (const wb of ["02A", "02B", "02C", "02D", "02E"] as const) {
      await putPhase(team.id, wb, "approved")
    }

    await database.insert(phaseSubmissions).values({
      projectId: team.id,
      workbook: "02E",
      submittedBy: team.kwaku,
      submittedAt: NOW,
      decision: "approved",
      decidedBy: team.lecturer,
      decidedAt: NOW,
      checkResults: [],
      limitValues: {},
      result: "not_feasible",
      resultFound: {
        found: "Not feasible",
        screen: { toolId: EDDMS_QA, name: "EDDMS 7-Gate & QA" },
      },
      isThesisOnly: true,
      thesisOnlyReason: "Time ran out",
    })
    await putPhase(team.id, "02F", "skipped")
    await putPhase(team.id, "02G", "open")

    // CH-02 is active; CH-08 (Prototype Build & Test Results) is left out when 02F is skipped!
    await putRecord(team.id, "02G-CH-02", {
      sections: [
        { heading: "Background", text: "Palm kernel shelling context." },
      ],
    })
    await putRecord(team.id, "02G-CH-08", {
      sections: [{ heading: "Skipped", text: "Should not appear." }],
    })

    const after = await listAttachable({
      ctx: world.as(team.kwaku),
      input: { projectId: team.id },
    })

    expect(after.groups.map(({ heading }) => heading)).toContain("Thesis")
    expect(after.byKey.get(`thesis:${THESIS_TARGET_ID}`)).toMatchObject({
      state: "draft",
    })
    expect(after.byKey.has("screen:02G-CH-02")).toBe(true)
    expect(after.byKey.has("screen:02G-CH-08")).toBe(false)

    // Thesis shows Draft even while the last phase is in review, and Approved once approved.
    await putPhase(team.id, "02G", "in_review")

    const inReview = await listAttachable({
      ctx: world.as(team.kwaku),
      input: { projectId: team.id },
    })

    expect(inReview.byKey.get(`thesis:${THESIS_TARGET_ID}`)).toMatchObject({
      state: "draft",
    })

    await putPhase(team.id, "02G", "approved")

    const approved = await listAttachable({
      ctx: world.as(team.kwaku),
      input: { projectId: team.id },
    })

    expect(approved.byKey.get(`thesis:${THESIS_TARGET_ID}`)).toMatchObject({
      state: "approved",
    })
  })
})

describe("attaching, sending, retrying, copying and reading PDFs", () => {
  it("refuses an eleventh pick and picks from another project", async () => {
    const emailId = await world.complete(team)

    // Eleven picks are refused with the exact message.
    const eleven: EmailPick[] = Array.from({ length: 11 }, (_v, i) => ({
      kind: "screen",
      targetId: `02A-P${i}`,
    }))

    expect(await refused(attachPicks(emailId, eleven))).toBe(
      attachmentMessages.tooMany
    )

    // An uploaded PDF from another project is refused.
    const otherId = await world.start(team.kwaku, team.workspace)
    const memory = makeMemoryStorage()

    const otherPdf = await putFile(otherId, memory, {
      name: "secret.pdf",
      bytes: await samplePdf([{ text: "Secret" }]),
    })

    await putPhase(otherId, "02E", "open")
    await putRecord(otherId, UPLOAD_TOOL, drawingsPayload([otherPdf.id]))

    expect(
      await refused(
        attachPicks(emailId, [{ kind: "upload", targetId: otherPdf.id }])
      )
    ).toBe(attachmentMessages.cannotAttach)

    // Supervisor and observer cannot attach PDFs.
    expect(
      await refused(
        attachPicks(
          emailId,
          [{ kind: "screen", targetId: MASTER_SPEC }],
          team.lecturer
        )
      )
    ).toBe("Only the team can do this.")
    expect(
      await refused(
        attachPicks(
          emailId,
          [{ kind: "screen", targetId: MASTER_SPEC }],
          team.observer
        )
      )
    ).toBe("Only the team can do this.")
  })

  it("refuses stale whole-draft saves across text and picks, and lets an identical retry pass", async () => {
    const emailId = await world.complete(team)

    const initial = await attachPicks(emailId, [
      { kind: "screen", targetId: MASTER_SPEC },
    ])

    const rowAtInitial = await world.rowOf(emailId)

    const leaderValues = {
      recipientName: rowAtInitial.recipientName,
      organisation: rowAtInitial.organisation,
      recipientEmail: rowAtInitial.recipientEmail,
      copiesTo: rowAtInitial.copiesTo,
      subject: rowAtInitial.subject,
      message: rowAtInitial.message,
    }

    const initialPicks: EmailPick[] = [
      { kind: "screen", targetId: MASTER_SPEC },
    ]

    // Sending the exact same whole draft twice (retry after a lost answer) passes.
    const retried = await saveEmail({
      ctx: world.as(team.kwaku),
      input: {
        projectId: team.id,
        emailId,
        values: leaderValues,
        picks: initialPicks,
        expectedSavedAt: new Date(initial.savedAt.getTime() - 1000),
      },
      now: NOW,
    })

    expect(retried.savedAt.getTime()).toBe(initial.savedAt.getTime())

    // Teammate updates the message while keeping the same pick.
    const teammateValues = { ...leaderValues, message: "TEAMMATE TEXT" }

    const teammateTextSave = await saveEmail({
      ctx: world.as(team.esi),
      input: {
        projectId: team.id,
        emailId,
        values: teammateValues,
        picks: initialPicks,
        expectedSavedAt: initial.savedAt,
      },
      now: NOW,
    })

    // Unchanged picks with old text over a teammate's newer text is refused.
    expect(
      await refused(
        saveEmail({
          ctx: world.as(team.kwaku),
          input: {
            projectId: team.id,
            emailId,
            values: leaderValues,
            picks: initialPicks,
            expectedSavedAt: initial.savedAt,
          },
          now: NOW,
        })
      )
    ).toBe(emailMessages.changed)

    expect((await world.rowOf(emailId)).message).toBe("TEAMMATE TEXT")

    // Teammate adds a second PDF while keeping the text unchanged.
    const teammatePicks: EmailPick[] = [
      { kind: "screen", targetId: MASTER_SPEC },
      { kind: "screen", targetId: DESIGN_BRIEF },
    ]

    await saveEmail({
      ctx: world.as(team.esi),
      input: {
        projectId: team.id,
        emailId,
        values: teammateValues,
        picks: teammatePicks,
        expectedSavedAt: teammateTextSave.savedAt,
      },
      now: NOW,
    })

    // Unchanged text with old picks over a teammate's newer picks is refused.
    expect(
      await refused(
        saveEmail({
          ctx: world.as(team.kwaku),
          input: {
            projectId: team.id,
            emailId,
            values: teammateValues,
            picks: initialPicks,
            expectedSavedAt: teammateTextSave.savedAt,
          },
          now: NOW,
        })
      )
    ).toBe(emailMessages.changed)

    const stored = await world.read(team, team.kwaku, emailId)

    expect(stored.kind).toBe("draft")

    if (stored.kind === "draft") {
      expect(stored.files.map(({ targetId }) => targetId)).toEqual([
        MASTER_SPEC,
        DESIGN_BRIEF,
      ])
    }
  })

  it("attaches a thesis chapter with the same file name and content as its own download", async () => {
    for (const wb of ["02A", "02B", "02C", "02D", "02E", "02F"] as const) {
      await putPhase(team.id, wb, "approved")
    }

    await putPhase(team.id, "02G", "open")

    const chapterTool = "02G-CH-02"

    await putRecord(team.id, chapterTool, {
      sections: [
        {
          heading: "Problem background",
          text: "Smallholder palm kernel processors crack kernels manually.",
        },
      ],
    })

    const memory = makeMemoryStorage()
    const transport = createFakeTransport()
    const emailId = await world.complete(team)

    await attachPicks(emailId, [{ kind: "screen", targetId: chapterTool }])

    const row = await world.rowOf(emailId)
    const sentAt = new Date("2027-01-12T10:00:00Z")

    await sendProjectEmail({
      ctx: world.as(team.kwaku, transport),
      input: {
        projectId: team.id,
        emailId,
        expectedSavedAt: row.savedAt,
      },
      now: sentAt,
      storage: memory.storage,
    })

    const [attachment] = transport.sent[0]!.attachments!

    const own = await thesisPdf({
      ctx: world.as(team.kwaku),
      input: { projectId: team.id, chapter: shownToolId(chapterTool) },
      now: new Date("2027-01-13T15:30:00Z"),
      storage: memory.storage,
    })

    expect(attachment!.filename).toBe(own.fileName)

    const withoutFootTime = (pages: Awaited<ReturnType<typeof readPdf>>) =>
      pages
        .map(({ text }) =>
          text.replaceAll(/Downloaded .+ UTC/g, "Downloaded TIME UTC")
        )
        .join("\n")

    const [attachedText, ownText] = await Promise.all([
      readPdf(Buffer.from(attachment!.content, "base64")),
      readPdf(own.content),
    ])

    expect(withoutFootTime(attachedText)).toBe(withoutFootTime(ownText))
  })

  it("sends PDFs with deduplicated names, freezes them against edits, and cleans up on concurrent Send", async () => {
    const memory = makeMemoryStorage()
    const pdf1 = await samplePdf([{ text: "First shaft" }])
    const pdf2 = await samplePdf([{ text: "Second shaft" }])

    const f1 = await putFile(team.id, memory, {
      name: "shaft.pdf",
      bytes: pdf1,
    })

    const f2 = await putFile(team.id, memory, {
      name: "Shaft.pdf",
      bytes: pdf2,
    })

    await putPhase(team.id, "02E", "open")
    await putRecord(team.id, UPLOAD_TOOL, drawingsPayload([f1.id, f2.id]))

    const emailId = await world.complete(team)

    await attachPicks(emailId, [
      { kind: "upload", targetId: f1.id },
      { kind: "upload", targetId: f2.id },
      { kind: "screen", targetId: MASTER_SPEC },
    ])

    const transport = createFakeTransport()
    const { savedAt } = await world.rowOf(emailId)

    // Two concurrent presses of Send: one succeeds, one fails and cleans up its stored files.
    const results = await Promise.allSettled([
      sendProjectEmail({
        ctx: world.as(team.kwaku, transport),
        input: { projectId: team.id, emailId, expectedSavedAt: savedAt },
        now: NOW,
        storage: memory.storage,
      }),
      sendProjectEmail({
        ctx: world.as(team.kwaku, transport),
        input: { projectId: team.id, emailId, expectedSavedAt: savedAt },
        now: NOW,
        storage: memory.storage,
      }),
    ])

    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1)
    expect(results.filter((r) => r.status === "rejected")).toHaveLength(1)
    expect(transport.sent).toHaveLength(1)

    const attachments = transport.sent[0]!.attachments!

    expect(attachments.map((a) => a.filename)).toEqual([
      "shaft.pdf",
      "Shaft (2).pdf",
      expect.stringMatching(/^P1\.6 Master Design Spec.*\.pdf$/),
    ])
    expect(Buffer.from(attachments[0]!.content, "base64")).toEqual(pdf1)
    expect(Buffer.from(attachments[1]!.content, "base64")).toEqual(pdf2)

    // Only the 2 original uploads + 3 stored files of the winning attempt remain in storage.
    expect(memory.files.size).toBe(2 + 3)

    // Changing Master Design Spec afterwards never changes the stored PDF of the sent email.
    const sentMasterBytes = Buffer.from(attachments[2]!.content, "base64")

    await putRecord(team.id, MASTER_SPEC, {
      specifications: [
        { id: "DS-001", parameter: "Changed after send", target: "999 kg/hr" },
      ],
    })

    const opened = await readEmailFile({
      ctx: world.as(team.observer),
      input: { emailId, place: "3" },
      storage: memory.storage,
    })

    expect(opened.content).toEqual(sentMasterBytes)

    // Database refuses adding, changing or deleting files of a sent email.
    await expect(
      database.insert(projectEmailFiles).values({
        emailId,
        place: 4,
        kind: "screen",
        targetId: DESIGN_BRIEF,
        pickName: "P1.1 Design Brief",
      })
    ).rejects.toThrow()
    await expect(
      database
        .update(projectEmailFiles)
        .set({ fileName: "tampered.pdf" })
        .where(
          and(
            eq(projectEmailFiles.emailId, emailId),
            eq(projectEmailFiles.place, 1)
          )
        )
    ).rejects.toThrow()
    await expect(
      database
        .delete(projectEmailFiles)
        .where(
          and(
            eq(projectEmailFiles.emailId, emailId),
            eq(projectEmailFiles.place, 1)
          )
        )
    ).rejects.toThrow()
  })

  it("leaves draft untouched and cleans up stored files when a PDF cannot be made, storage fails, pick is gone, or size exceeds 15 MB", async () => {
    const memory = makeMemoryStorage()
    const pdfBytes = await samplePdf([{ text: "Small drawing" }])

    const goodFile = await putFile(team.id, memory, {
      name: "shaft-drawing.pdf",
      bytes: pdfBytes,
    })

    const missingBytesFile = await putFile(team.id, memory, {
      name: "broken-drawing.pdf",
      bytes: pdfBytes,
    })

    await putPhase(team.id, "02E", "open")
    await putRecord(
      team.id,
      UPLOAD_TOOL,
      drawingsPayload([goodFile.id, missingBytesFile.id])
    )

    // 1. Reading a PDF fails (bytes missing in storage).
    const email1 = await world.complete(team)

    await attachPicks(email1, [
      { kind: "upload", targetId: missingBytesFile.id },
    ])
    memory.failReadKey = missingBytesFile.key

    const transport = createFakeTransport()

    expect(
      await refused(
        sendProjectEmail({
          ctx: world.as(team.kwaku, transport),
          input: {
            projectId: team.id,
            emailId: email1,
            expectedSavedAt: (await world.rowOf(email1)).savedAt,
          },
          now: NOW,
          storage: memory.storage,
        })
      )
    ).toBe(attachmentMessages.couldNotAttach("broken-drawing.pdf"))
    expect((await world.rowOf(email1)).state).toBe("draft")
    expect(transport.sent).toHaveLength(0)

    // 1b. TooManyDownloadsError gets its own message.
    memory.readError = new TooManyDownloadsError()
    expect(
      await refused(
        sendProjectEmail({
          ctx: world.as(team.kwaku, transport),
          input: {
            projectId: team.id,
            emailId: email1,
            expectedSavedAt: (await world.rowOf(email1)).savedAt,
          },
          now: NOW,
          storage: memory.storage,
        })
      )
    ).toBe(attachmentMessages.tooManyAtOnce)
    memory.failReadKey = undefined
    memory.readError = undefined

    // 2. Storing the 2nd of 2 files fails -> 1st stored file is removed again.
    const email2 = await world.complete(team)

    await attachPicks(email2, [
      { kind: "upload", targetId: goodFile.id },
      { kind: "screen", targetId: MASTER_SPEC },
    ])

    const countBefore = memory.files.size

    memory.failWriteAt = 2
    expect(
      await refused(
        sendProjectEmail({
          ctx: world.as(team.kwaku, transport),
          input: {
            projectId: team.id,
            emailId: email2,
            expectedSavedAt: (await world.rowOf(email2)).savedAt,
          },
          now: NOW,
          storage: memory.storage,
        })
      )
    ).toBe(attachmentMessages.couldNotAttach("P1.6 Master Design Spec"))
    expect((await world.rowOf(email2)).state).toBe("draft")
    expect(transport.sent).toHaveLength(0)
    expect(memory.files.size).toBe(countBefore)
    memory.failWriteAt = undefined

    // 3. Combined size > 15 MB is refused before storing anything.
    const huge = await putFile(team.id, memory, {
      name: "huge.pdf",
      bytes: Buffer.alloc(MOST_EMAIL_PDF_BYTES + 1, 0x25),
    })

    await putRecord(
      team.id,
      UPLOAD_TOOL,
      drawingsPayload([goodFile.id, huge.id])
    )

    const email3 = await world.complete(team)

    await attachPicks(email3, [{ kind: "upload", targetId: huge.id }])

    const beforeHuge = memory.files.size

    expect(
      await refused(
        sendProjectEmail({
          ctx: world.as(team.kwaku, transport),
          input: {
            projectId: team.id,
            emailId: email3,
            expectedSavedAt: (await world.rowOf(email3)).savedAt,
          },
          now: NOW,
          storage: memory.storage,
        })
      )
    ).toBe(attachmentMessages.tooLarge)
    expect((await world.rowOf(email3)).state).toBe("draft")
    expect(memory.files.size).toBe(beforeHuge)

    // 4. A pick is removed from the screen before sending -> refused naming it.
    await putRecord(team.id, UPLOAD_TOOL, { drawings: [] })
    expect(
      await refused(
        sendProjectEmail({
          ctx: world.as(team.kwaku, transport),
          input: {
            projectId: team.id,
            emailId: email2,
            expectedSavedAt: (await world.rowOf(email2)).savedAt,
          },
          now: NOW,
          storage: memory.storage,
        })
      )
    ).toBe(attachmentMessages.pickGone("shaft-drawing.pdf"))
    expect((await world.rowOf(email2)).state).toBe("draft")
    expect(transport.sent).toHaveLength(0)
  })

  it("without a storage, refuses an email with a PDF and sends one without", async () => {
    const transport = createFakeTransport()

    const send = async (emailId: string) =>
      sendProjectEmail({
        ctx: world.as(team.kwaku, transport),
        input: {
          projectId: team.id,
          emailId,
          expectedSavedAt: (await world.rowOf(emailId)).savedAt,
        },
        now: NOW,
        // What the app definition gives on a deployed app without the settings of R2.
        storage: { seed: seedFiles },
      })

    await putRecord(team.id, MASTER_SPEC, {})

    const withPdf = await world.complete(team)

    await attachPicks(withPdf, [{ kind: "screen", targetId: MASTER_SPEC }])
    expect(await refused(send(withPdf))).toBe(
      attachmentMessages.couldNotAttach("P1.6 Master Design Spec")
    )
    expect((await world.rowOf(withPdf)).state).toBe("draft")
    expect(transport.sent).toHaveLength(0)

    await send(await world.complete(team))
    expect(transport.sent).toHaveLength(1)
  })

  it("sends stored bytes on Try again even after Master Design Spec changes, and stays Not sent if storage fails", async () => {
    const memory = makeMemoryStorage()
    const emailId = await world.complete(team)

    await attachPicks(emailId, [{ kind: "screen", targetId: MASTER_SPEC }])

    const firstOutcome = await sendProjectEmail({
      ctx: world.as(team.kwaku, failing),
      input: {
        projectId: team.id,
        emailId,
        expectedSavedAt: (await world.rowOf(emailId)).savedAt,
      },
      now: NOW,
      storage: memory.storage,
    })

    expect(firstOutcome).toBe("not_sent")

    const storedOnFirstTry = await readEmailFile({
      ctx: world.as(team.kwaku),
      input: { emailId, place: "1" },
      storage: memory.storage,
    })

    // Observer cannot open a file of a Not sent email.
    expect(
      await refused(
        readEmailFile({
          ctx: world.as(team.observer),
          input: { emailId, place: "1" },
          storage: memory.storage,
        })
      )
    ).toBe("Page not found")

    // Nor can anyone when the app does not have the storage the file is in.
    expect(
      await refused(
        readEmailFile({
          ctx: world.as(team.kwaku),
          input: { emailId, place: "1" },
          storage: {},
        })
      )
    ).toBe("Page not found")

    // Outsider cannot open any file either.
    const outsider = await world.addPerson("Ama Outsider", "out@x.example")

    expect(
      await refused(
        readEmailFile({
          ctx: world.as(outsider),
          input: { emailId, place: "1" },
          storage: memory.storage,
        })
      )
    ).toBe("Page not found")

    // Change Master Design Spec after the failed attempt.
    await putRecord(team.id, MASTER_SPEC, {
      specifications: [
        { id: "DS-001", parameter: "Completely different", target: "1 kg/hr" },
      ],
    })

    // If the stored file cannot be read, email stays Not sent.
    const [storedKey] = [...memory.files.keys()]
    const retryTransport = createFakeTransport()

    memory.failReadKey = storedKey
    expect(
      await tryEmailAgain({
        ctx: world.as(team.kwaku, retryTransport),
        input: { projectId: team.id, emailId },
        now: new Date(NOW.getTime() + 60_000),
        storage: memory.storage,
      })
    ).toBe("not_sent")
    expect((await world.rowOf(emailId)).state).toBe("not_sent")
    expect(retryTransport.sent).toHaveLength(0)

    // Once storage is readable again, Try again sends the exact stored bytes from the first try.
    memory.failReadKey = undefined
    expect(
      await tryEmailAgain({
        ctx: world.as(team.kwaku, retryTransport),
        input: { projectId: team.id, emailId },
        now: new Date(NOW.getTime() + 120_000),
        storage: memory.storage,
      })
    ).toBe("sent")

    expect(retryTransport.sent).toHaveLength(1)
    expect(
      Buffer.from(retryTransport.sent[0]!.attachments![0]!.content, "base64")
    ).toEqual(storedOnFirstTry.content)

    // Now that it is Sent, observer can open it, while outsider still gets Page not found.
    const asObserver = await readEmailFile({
      ctx: world.as(team.observer),
      input: { emailId, place: "1" },
      storage: memory.storage,
    })

    expect(asObserver.content).toEqual(storedOnFirstTry.content)
    expect(
      await refused(
        readEmailFile({
          ctx: world.as(outsider),
          input: { emailId, place: "1" },
          storage: memory.storage,
        })
      )
    ).toBe("Page not found")
  })

  it("copies a sent email to one new draft, drops picks no longer offered, and keeps the original", async () => {
    const memory = makeMemoryStorage()

    const uploaded = await putFile(team.id, memory, {
      name: "temp-spec.pdf",
      bytes: await samplePdf([{ text: "Temp" }]),
    })

    await putPhase(team.id, "02E", "open")
    await putRecord(team.id, UPLOAD_TOOL, drawingsPayload([uploaded.id]))

    const sentId = await world.complete(team, COMPLETE)

    await attachPicks(sentId, [
      { kind: "screen", targetId: MASTER_SPEC },
      { kind: "upload", targetId: uploaded.id },
    ])

    await sendProjectEmail({
      ctx: world.as(team.kwaku, createFakeTransport()),
      input: {
        projectId: team.id,
        emailId: sentId,
        expectedSavedAt: (await world.rowOf(sentId)).savedAt,
      },
      now: NOW,
      storage: memory.storage,
    })

    // Remove the uploaded PDF from the screen so it is no longer offered.
    await putRecord(team.id, UPLOAD_TOOL, { drawings: [] })

    const dialogId = crypto.randomUUID()

    const first = await copyEmail({
      ctx: world.as(team.esi),
      input: { projectId: team.id, emailId: sentId, dialogId },
      now: NOW,
    })

    // Pressing twice with the same dialogId makes one draft.
    const second = await copyEmail({
      ctx: world.as(team.esi),
      input: { projectId: team.id, emailId: sentId, dialogId },
      now: NOW,
    })

    expect(second.id).toBe(first.id)

    const copied = await world.read(team, team.esi, first.id)

    expect(copied.kind).toBe("draft")

    if (copied.kind === "draft") {
      expect(copied.values).toEqual({
        recipientName: COMPLETE.recipientName,
        organisation: COMPLETE.organisation,
        recipientEmail: COMPLETE.recipientEmail.toLowerCase(),
        copiesTo: COMPLETE.copiesTo,
        subject: COMPLETE.subject,
        message: COMPLETE.message,
      })
      // MASTER_SPEC stays; temp-spec.pdf (no longer offered) is left out.
      expect(copied.files.map(({ targetId }) => targetId)).toEqual([
        MASTER_SPEC,
      ])
    }

    // Draft files have no /api/emails/.../files/... address of their own.
    expect(
      await refused(
        readEmailFile({
          ctx: world.as(team.kwaku),
          input: { emailId: first.id, place: "1" },
          storage: memory.storage,
        })
      )
    ).toBe("Page not found")

    // Supervisor cannot copy; closed project cannot copy.
    expect(
      await refused(
        copyEmail({
          ctx: world.as(team.lecturer),
          input: {
            projectId: team.id,
            emailId: sentId,
            dialogId: crypto.randomUUID(),
          },
        })
      )
    ).toBe("Only the team can do this.")

    await database
      .update(projects)
      .set({ status: "closed" })
      .where(eq(projects.id, team.id))
    await expect(
      copyEmail({
        ctx: world.as(team.kwaku),
        input: {
          projectId: team.id,
          emailId: sentId,
          dialogId: crypto.randomUUID(),
        },
      })
    ).rejects.toMatchObject({ code: "INVALID_STATE" })

    // Original sent email did not change.
    const original = await world.rowOf(sentId)

    expect(original.state).toBe("sent")
  })
})
