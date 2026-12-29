import { and, asc, eq, like } from "drizzle-orm"
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest"

import { auditLog, projectEmails, projects } from "@/db/schema"
import { emailMessages, type EmailValues } from "@/lib/project-emails/rules"
import { refused } from "@/server/phases/testing"
import { openProject } from "@/server/projects/with-project"

import { hasEmailsPage } from "./access"
import {
  COMPLETE,
  createEmailWorld,
  minutesAfter,
  type EmailTeam,
} from "./testing"
import { createEmail, saveEmail } from "./write-email"

vi.setConfig({ testTimeout: 40_000 })

const world = createEmailWorld()

const { database, begin, as, create, save, complete, send, remove } = world

const { read, list, rowOf } = world

const NOT_FOUND = "Page not found"

const ONLY_TEAM = "Only the team can do this."

const NO_PLAN = "Academy Free does not include the email builder."

let team: EmailTeam

beforeEach(async () => {
  team = await begin()
})

afterAll(async () => {
  await database.pool.end()
})

const endPlan = () =>
  world.setWorkspace(team.workspace, {
    plan: "capstone_pro",
    planEndsOn: "2026-01-01",
  })

const setStatus = (status: "active" | "closed" | "completed") =>
  database.update(projects).set({ status }).where(eq(projects.id, team.id))

const auditOf = (emailId: string) =>
  database
    .select({ field: auditLog.field, says: auditLog.newValue })
    .from(auditLog)
    .where(
      and(
        eq(auditLog.projectId, team.id),
        like(auditLog.field, `emails.${emailId}%`)
      )
    )
    .orderBy(asc(auditLog.field), asc(auditLog.id))

describe("a new email", () => {
  it("starts with the text of its template and is listed for the team", async () => {
    const emailId = await create(team, team.esi, "visit")

    expect(await read(team, team.kwaku, emailId)).toMatchObject({
      kind: "draft",
      values: {
        subject: "Request to visit [Place]",
        message: expect.stringContaining("We would like to visit [Place]"),
      },
      facts: {
        senderName: "Kwaku Boateng",
        ourTeam: "a student project team from Mechanical, KNUST",
      },
      hasSupervisor: true,
    })
    expect((await list(team, team.kwaku)).drafts).toMatchObject([
      { id: emailId, by: "Esi Mansah", state: "draft" },
    ])
  })

  it("is made once by one dialog, also at the same moment", async () => {
    const dialogId = crypto.randomUUID()

    const press = (template = "visit", actor = team.esi) =>
      createEmail({
        ctx: as(actor),
        input: { projectId: team.id, dialogId, template },
      })

    const [one, other] = await Promise.all([press(), press()])

    expect(one.id).toBe(other.id)
    expect(await database.select().from(projectEmails)).toHaveLength(1)
    expect(await refused(press("results"))).toContain("created already")
    expect(await refused(press("visit", team.kwaku))).toContain(
      "created already"
    )
  })

  it("needs a template", async () => {
    await expect(create(team, team.esi, "letter")).rejects.toMatchObject({
      cause: {
        issues: [expect.objectContaining({ message: "Choose a template." })],
      },
    })
  })
})

describe("a draft", () => {
  it("is saved as it is typed, and an older copy is refused", async () => {
    const emailId = await create(team, team.kwaku)
    const first = (await rowOf(emailId)).savedAt
    const { savedAt } = await save(team, team.esi, emailId, { message: "" })

    expect(savedAt.getTime()).toBeGreaterThan(first.getTime())
    expect(await rowOf(emailId)).toMatchObject({
      ...COMPLETE,
      message: "",
      changedBy: team.esi,
    })
    expect(
      await refused(save(team, team.kwaku, emailId, { subject: "Mine" }, first))
    ).toBe("Someone else changed this email. Reload to see it.")
    expect((await rowOf(emailId)).subject).toBe(COMPLETE.subject)

    // The answer to the last save was lost, so the same is sent again.
    expect(await save(team, team.esi, emailId, { message: "" }, first)).toEqual(
      { savedAt, files: [] }
    )
  })

  it("takes what was typed after a save whose answer was lost, and only over one's own copy", async () => {
    const emailId = await create(team, team.kwaku)
    const { savedAt } = await save(team, team.esi, emailId, {})
    const lost = { ...COMPLETE, organisation: "Lost" }

    await save(team, team.esi, emailId, lost, savedAt)

    const next = (actor: string, unanswered: EmailValues[]) =>
      saveEmail({
        ctx: as(actor),
        input: {
          projectId: team.id,
          emailId,
          values: { ...lost, message: "Typed since" },
          picks: [],
          expectedSavedAt: savedAt,
          unanswered,
        },
      })

    // Nothing was sent before, something else was, or somebody else saved the same.
    expect(await refused(next(team.esi, []))).toBe(emailMessages.changed)
    expect(await refused(next(team.esi, [COMPLETE]))).toBe(
      emailMessages.changed
    )
    expect(await refused(next(team.kwaku, [lost]))).toBe(emailMessages.changed)

    await next(team.esi, [COMPLETE, lost])
    expect(await rowOf(emailId)).toMatchObject({
      organisation: "Lost",
      message: "Typed since",
    })
  })

  it("can be deleted by any student, and by nobody else", async () => {
    const emailId = await complete(team)

    for (const actor of [
      team.lecturer,
      team.helper,
      team.mentor,
      team.observer,
    ]) {
      expect(await refused(remove(team, actor, emailId))).toBe(ONLY_TEAM)
      expect(await refused(save(team, actor, emailId))).toBe(ONLY_TEAM)
      expect(await refused(create(team, actor))).toBe(ONLY_TEAM)
    }

    expect(await refused(remove(team, team.abena, emailId))).toBe(NOT_FOUND)

    await remove(team, team.esi, emailId)
    expect(await refused(read(team, team.kwaku, emailId))).toBe(NOT_FOUND)
  })

  it("leaves lines in the audit log that never say what is in it", async () => {
    const emailId = await create(team, team.kwaku)

    await save(team, team.esi, emailId)
    await remove(team, team.esi, emailId)

    const lines = await auditOf(emailId)

    expect(new Set(lines.map(({ says }) => says))).toEqual(
      new Set(["created", "changed", "deleted"])
    )
    expect(JSON.stringify(lines)).not.toMatch(/boakye|lab@|drum/i)
    expect(lines.map(({ field }) => field)).toEqual(
      expect.arrayContaining([
        `emails.${emailId}`,
        `emails.${emailId}.recipientEmail`,
        `emails.${emailId}.message`,
      ])
    )
  })
})

describe("who reads what", () => {
  it("shows drafts to the students and the confirmed supervisor alone", async () => {
    const emailId = await complete(team)

    for (const actor of [team.kwaku, team.esi, team.lecturer]) {
      expect((await list(team, actor)).drafts).toHaveLength(1)
      expect((await read(team, actor, emailId)).kind).toBe("draft")
    }

    expect(await read(team, team.lecturer, emailId)).toMatchObject({
      may: { write: false, send: false, delete: false },
    })
    expect(await read(team, team.esi, emailId)).toMatchObject({
      may: { write: true, send: false, delete: true },
    })

    const readers = [team.helper, team.mentor, team.observer]

    for (const actor of readers) {
      expect(await list(team, actor)).toEqual({ sent: [], mayWrite: false })
      expect(await refused(read(team, actor, emailId))).toBe(NOT_FOUND)
    }

    await world.unconfirm(team)
    expect(await list(team, team.lecturer)).toEqual({
      sent: [],
      mayWrite: false,
    })
    expect(await refused(read(team, team.lecturer, emailId))).toBe(NOT_FOUND)
    expect(await refused(list(team, team.abena))).toBe(NOT_FOUND)
    expect(await refused(read(team, team.kwaku, "abc"))).toBe(NOT_FOUND)
  })

  it("never gives the addresses to those who only read what was sent", async () => {
    const emailId = await complete(team)

    await send(team, team.kwaku, emailId)

    for (const actor of [team.helper, team.mentor, team.observer]) {
      const seen = JSON.stringify([
        await read(team, actor, emailId),
        await list(team, actor),
      ])

      expect(seen).not.toMatch(/boakye-metal|lab@|student\.lead|Replies go to/i)
      expect(seen).toContain("Sent by Kwaku Boateng for the student project")
    }

    for (const actor of [team.esi, team.lecturer]) {
      expect(await read(team, actor, emailId)).toMatchObject({
        recipientEmail: "sales@boakye-metal.example",
        copies: ["lab@university.example"],
        replyTo: "student.lead@university.example",
        replyLine: "Replies go to student.lead@university.example.",
        mayTryAgain: false,
      })
    }
  })

  it("lists the newest first", async () => {
    const older = await complete(team)
    const newer = await complete(team)

    await save(team, team.esi, older, { subject: "Changed last" })
    expect((await list(team, team.kwaku)).drafts?.map(({ id }) => id)).toEqual([
      older,
      newer,
    ])

    await send(team, team.kwaku, older, { now: minutesAfter(1) })
    await send(team, team.kwaku, newer, { now: minutesAfter(2) })
    expect((await list(team, team.observer)).sent.map(({ id }) => id)).toEqual([
      newer,
      older,
    ])
  })
})

describe("the plan and the project", () => {
  const hasPage = async (actor: string) =>
    hasEmailsPage(
      as(actor),
      await openProject({ ctx: as(actor), input: { projectId: team.id } })
    )

  it("has no page on a plan without emails until there is one to read", async () => {
    await endPlan()
    expect(await hasPage(team.kwaku)).toBe(false)
    expect(await refused(list(team, team.kwaku))).toBe(NOT_FOUND)
    expect(await refused(create(team, team.kwaku))).toBe(NO_PLAN)

    await world.setWorkspace(team.workspace, { planEndsOn: null })
    expect(await hasPage(team.observer)).toBe(true)

    const draft = await complete(team)
    const sent = await complete(team)

    await endPlan()
    expect(await hasPage(team.esi)).toBe(true)
    // Only a draft is there, which an observer may not read.
    expect(await hasPage(team.observer)).toBe(false)

    await world.setWorkspace(team.workspace, { planEndsOn: null })
    await send(team, team.kwaku, sent)
    await endPlan()
    expect(await hasPage(team.observer)).toBe(true)
    expect((await list(team, team.kwaku)).mayWrite).toBe(false)
    expect(await refused(save(team, team.esi, draft))).toBe(NO_PLAN)
    expect(await refused(send(team, team.kwaku, draft))).toBe(NO_PLAN)
    expect(await refused(world.again(team, team.kwaku, draft))).toBe(NO_PLAN)

    // Deleting needs no plan.
    await remove(team, team.esi, draft)
  })

  it("takes emails after the final approval, and none once closed early", async () => {
    await setStatus("completed")

    const finished = await complete(team)

    expect(await send(team, team.kwaku, finished)).toBe("sent")

    const draft = await complete(team)

    await setStatus("closed")

    for (const change of [
      () => send(team, team.kwaku, draft),
      () => save(team, team.kwaku, draft, { subject: "Late" }),
      () => create(team, team.kwaku),
      () => remove(team, team.kwaku, draft),
    ]) {
      expect(await refused(change())).toBe("This project is closed.")
    }

    expect(await read(team, team.kwaku, draft)).toMatchObject({
      may: { write: false, send: false, delete: false },
    })
    expect((await list(team, team.kwaku)).sent).toHaveLength(1)
  })
})
