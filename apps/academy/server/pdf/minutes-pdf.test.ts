import { readPdf } from "@imhogen/engine/testing/read-pdf"
import { count } from "drizzle-orm"
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest"

import { minutesForms } from "@/db/minutes-lists"
import { auditLog, supervisorRequests } from "@/db/schema"
import { createFinalWorld } from "@/server/minutes/testing-final"
import { refused, type Team } from "@/server/phases/testing"

import { minutesContent, minutesPdf } from "./minutes-pdf"

vi.setConfig({ testTimeout: 40_000 })

const world = createFinalWorld()

const { database, ctx, completeDraft, finalize, task } = world

const NOT_THERE = "These minutes are not there."

const now = new Date("2027-01-12T14:05:00Z")

let team: Team

beforeEach(async () => {
  team = await world.setUp()
})

afterAll(async () => {
  await database.pool.end()
})

const contentOf = (actor: string, minutesId: string) =>
  minutesContent({ ctx: ctx(actor), input: { minutesId }, now })

describe("the PDF of minutes", () => {
  it.each(minutesForms)("holds all that %s has", async (form) => {
    const id = await completeDraft(team, {
      form,
      title: "AG-4 Review",
      tasks: [task(team.esi)],
    })

    await finalize(team, team.kwaku, id)
    await world.correct(team, team.kwaku, id, "It is 2.5 mm.")

    const pdf = await minutesPdf({
      ctx: ctx(team.esi),
      input: { minutesId: id },
      now,
    })

    const text = (await readPdf(pdf.content))
      .map((page) => page.text)
      .join(" ")
      .replaceAll(/\s+/g, " ")

    for (const part of [
      "P1 Brief and specifications",
      "Finalized",
      "Kwaku Boateng (PL)",
      "Esi Mansah (DE)",
      "0 of 1 resolved",
      "Signed off",
      "Corrections",
      "It is 2.5 mm.",
      "Downloaded",
    ]) {
      expect(text).toContain(part)
    }

    // No ID of a person or a link in place of a name.
    expect(text).not.toMatch(/[0-9a-f]{8}-[0-9a-f]{4}-|\["/)
    expect(pdf.fileName).toMatch(/^AG-4 Review - .+\.pdf$/)
  })

  it("names a co-supervisor who took the notes as people read it", async () => {
    const noteTaker = await world.joinAs(team, "Dr. Yaw Boadu", "CoSupervisor")
    const id = await completeDraft(team, { noteTaker })

    const printed = async () =>
      JSON.stringify((await contentOf(team.kwaku, id)).content)

    expect(await printed()).toContain("Dr. Yaw Boadu (Co-supervisor)")
    await finalize(team, team.kwaku, id)
    expect(await printed()).toContain("Dr. Yaw Boadu (Co-supervisor)")
    expect(await printed()).not.toContain("CoSupervisor")
  })

  it("says the state, and has the watermark of the plan whatever it is", async () => {
    const id = await completeDraft(team)

    const said = async () => {
      const { content, look } = await contentOf(team.kwaku, id)

      return [content.state, look.watermark !== undefined]
    }

    expect(await said()).toEqual(["Draft", true])
    await finalize(team, team.kwaku, id)
    await world.approveOne(team, team.lecturer, id)
    expect(await said()).toEqual([expect.stringMatching(/^Approved \d/), true])

    await world.setWorkspace(team.workspace, { plan: "capstone_pro" })
    expect((await said())[1]).toBe(false)

    const draft = await completeDraft(team)

    expect((await contentOf(team.kwaku, draft)).look.watermark).toBeUndefined()
  })

  it("has the statuses of the moment", async () => {
    const id = await completeDraft(team, { tasks: [task(team.esi)] })

    await finalize(team, team.kwaku, id)
    await world.setStatus(team, team.esi, id, "ACT-01", "Resolved")
    expect(JSON.stringify((await contentOf(team.esi, id)).content)).toContain(
      "1 of 1 resolved"
    )
  })

  it("is of a draft for whoever writes them, and of finished ones for all on the project", async () => {
    const observer = await world.joinAs(team, "Kofi Asante", "Observer")
    const mentor = await world.joinAs(team, "Ing. Yaa Boakye", "Mentor")
    const id = await completeDraft(team)

    await contentOf(mentor, id)
    expect(await refused(contentOf(observer, id))).toBe(NOT_THERE)
    await finalize(team, team.kwaku, id)
    await contentOf(observer, id)
    await database
      .update(supervisorRequests)
      .set({ status: "refused", reason: "Not a lecturer" })
    await contentOf(team.lecturer, id)
    expect(
      await refused(contentOf(team.lecturer, await completeDraft(team)))
    ).toBe(NOT_THERE)
    expect(await refused(contentOf(team.ama, id))).toBe("Page not found")
    expect(await refused(contentOf(team.kwaku, "nothing"))).toBe(NOT_THERE)
  })

  it("writes no log line", async () => {
    const id = await completeDraft(team)
    const lines = () => database.select({ lines: count() }).from(auditLog)
    const before = await lines()

    await contentOf(team.kwaku, id)
    expect(await lines()).toEqual(before)
  })
})
