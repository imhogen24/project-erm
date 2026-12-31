import { randomUUID } from "node:crypto"

import { and, eq } from "drizzle-orm"
import { afterAll, beforeEach, describe, expect, it } from "vitest"

import {
  appFeedback,
  appFeedbackHistory,
  files,
  personCompanyRoles,
  personProjectRoles,
  supervisorContacts,
} from "@/db/schema"
import type { FeedbackForm } from "@/lib/app-feedback"
import { createWorld, NOW, type People } from "@/server/projects/testing"

import { feedbackChoicesOf } from "./feedback-choices"
import { publishQuote, takeQuoteOff } from "./publish-quote"
import { allowQuote, takeQuoteBack } from "./quote-permission"
import {
  countNewFeedback,
  listOwnFeedback,
  listReceivedFeedback,
  openFeedback,
} from "./read-feedback"
import { markReviewed } from "./review-feedback"
import { screenshotLink } from "./screenshot"
import { sendFeedback } from "./send-feedback"

const world = createWorld()

const { database, ctx } = world

const TEXT = "The checks showed us two missing loads. We fixed them."

const QUOTE = "The checks showed us two missing loads."

const SHOWN = `${QUOTE}…`

const MECHANICAL = "Mechanical at KNUST — Kwame Nkrumah Univ. of Science & Tech"

let who: People

let projectId: string

let finance: string

beforeEach(async () => {
  who = await world.setUp()
  projectId = await world.start(who.kwaku, who.workspace)
  finance = await world.addPerson("Efua Sackey", "finance@imhogen.example")
  await database
    .insert(personCompanyRoles)
    .values({ personId: finance, role: "Finance" })
})

afterAll(async () => {
  await database.pool.end()
})

const send = (
  actor: string,
  change: Partial<FeedbackForm & { formId: string }> = {},
  { hasQuotes = true, now = NOW }: { hasQuotes?: boolean; now?: Date } = {}
) =>
  sendFeedback({
    ctx: ctx(actor),
    input: {
      formId: randomUUID(),
      role: "student",
      projectId: "",
      groupId: "",
      part: "product_design",
      phase: "",
      rating: "4",
      worksWell: TEXT,
      toImprove: "",
      fileId: "",
      allowsQuote: false,
      ...change,
    },
    hasQuotes,
    now,
  })

const rowOf = async (id: string) => {
  const [row] = await database
    .select()
    .from(appFeedback)
    .where(eq(appFeedback.id, id))

  return row!
}

const rowsBy = (personId: string) =>
  database.select().from(appFeedback).where(eq(appFeedback.personId, personId))

const stepsOf = async (id: string) =>
  (
    await openFeedback({
      ctx: ctx(who.ama),
      input: { feedbackId: id },
      hasQuotes: true,
    })
  ).history.map(({ action }) => action)

const publish = (id: string, quote = QUOTE, actor = who.ama) =>
  publishQuote({
    ctx: ctx(actor),
    input: { feedbackId: id, quote },
    hasQuotes: true,
    now: NOW,
  })

const allow = (id: string, actor = who.kwaku) =>
  allowQuote({ ctx: ctx(actor), input: { feedbackId: id }, hasQuotes: true })

const takeBack = (id: string, actor = who.kwaku) =>
  takeQuoteBack({ ctx: ctx(actor), input: { feedbackId: id }, hasQuotes: true })

const NOT_FOUND = "Page not found"

const addFile = async (
  uploadedBy: string,
  more: Partial<typeof files.$inferInsert> = {}
) => {
  const [file] = await database
    .insert(files)
    .values({
      storage: "r2",
      key: `files/${randomUUID()}`,
      name: "parts-list.png",
      size: 9,
      contentType: "image/png",
      uploadedBy,
      ...more,
    })
    .returning()

  return file!.id
}

const giveRole = (personId: string, role: "CoSupervisor" | "Mentor" | "SUP") =>
  database.insert(personProjectRoles).values({ personId, projectId, role })

describe("the roles offered", () => {
  const rolesOf = async (personId: string) =>
    (await feedbackChoicesOf(database, personId)).roles.map(({ role }) => role)

  it("are those each person has, and no other", async () => {
    expect(await rolesOf(who.kwaku)).toEqual(["student"])
    // Lecturer at Set up your account, with no project.
    expect(await rolesOf(who.lecturer)).toEqual(["supervisor"])
    expect(await rolesOf(who.akua)).toEqual([
      "supervisor",
      "department_contact",
    ])
    expect(await rolesOf(who.ama)).toEqual([])

    await giveRole(who.lecturer, "CoSupervisor")
    await giveRole(who.akua, "Mentor")
    // A student never counts as a supervisor, whatever role they hold.
    await giveRole(who.kofi, "SUP")
    await database.insert(supervisorContacts).values({
      groupId: who.association,
      name: "Kofi Asante",
      email: "association.contact@university.example",
      position: "association_admin",
      howChecked: "Called",
      addedBy: who.ama,
    })

    expect(await rolesOf(who.lecturer)).toEqual(["supervisor", "co_supervisor"])
    expect(await rolesOf(who.akua)).toEqual([
      "supervisor",
      "association_mentor",
      "department_contact",
    ])
    expect(await rolesOf(who.kofi)).toEqual(["student", "association_contact"])
  })

  it("end for a contact who was removed", async () => {
    await database
      .update(supervisorContacts)
      .set({ removedAt: NOW, removedBy: who.ama })

    expect(await rolesOf(who.akua)).toEqual(["supervisor"])
  })

  it("have the projects somebody has that role on, each once", async () => {
    const { roles } = await feedbackChoicesOf(database, who.kwaku)

    expect(roles[0]!.projects).toMatchObject([
      { id: projectId, title: "Peeler", track: "AC-PD" },
    ])
    expect(
      (await feedbackChoicesOf(database, who.esi)).roles[0]!.projects
    ).toEqual([])
  })
})

describe("sending", () => {
  it("saves who, what and when, with one line of history", async () => {
    const { id } = await send(who.kwaku, { projectId, phase: "02C" })

    expect(await rowOf(id)).toMatchObject({
      personId: who.kwaku,
      role: "student",
      projectId,
      workbook: "02C",
      rating: 4,
      worksWell: TEXT,
      allowsQuote: false,
      sentAt: NOW,
    })
    expect(await stepsOf(id)).toEqual(["sent"])
    expect(
      await listOwnFeedback({ ctx: ctx(who.kwaku), hasQuotes: true })
    ).toMatchObject([
      { id, phase: "P3 Layout and calculations", quote: { state: "none" } },
    ])
    expect(await listOwnFeedback({ ctx: ctx(who.esi) })).toEqual([])
  })

  it("refuses a role, project, group or phase the person has not", async () => {
    for (const [change, message] of [
      [{ role: "supervisor" }, "Choose your role."],
      [{ role: "made up" }, "Choose your role."],
      [{ projectId: randomUUID() }, "Choose one of the projects shown."],
      // On no route, on another route, and without its project or its part.
      [{ projectId, phase: "99Z" }, "Choose one of the phases shown."],
      [{ projectId, phase: "04A" }, "Choose one of the phases shown."],
      [{ phase: "02A" }, "Choose one of the phases shown."],
      [
        { projectId, phase: "02A", part: "research" },
        "Choose one of the phases shown.",
      ],
      [{ groupId: who.mechanical }, "Choose the department or association."],
    ] as const) {
      await expect(
        send(who.kwaku, change),
        JSON.stringify(change)
      ).rejects.toThrow(message)
    }

    // Esi is on no project: as for one that does not exist.
    await expect(send(who.esi, { projectId })).rejects.toThrow(
      "Choose one of the projects shown."
    )
    await expect(
      send(who.akua, { role: "department_contact", groupId: who.association })
    ).rejects.toThrow("Choose the department or association.")
    expect(await database.select().from(appFeedback)).toEqual([])
  })

  it("is not there for staff without a student's or lecturer's account", async () => {
    for (const staff of [who.ama, finance]) {
      await expect(send(staff)).rejects.toThrow(NOT_FOUND)
    }
  })

  it("saves the same form once, also twice at the same time", async () => {
    const formId = randomUUID()

    const [one, two] = await Promise.all([
      send(who.kwaku, { formId }),
      send(who.kwaku, { formId }),
    ])

    expect(two).toEqual(one)
    expect(await rowsBy(who.kwaku)).toHaveLength(1)

    // Another person's form of that ID is another feedback.
    expect((await send(who.esi, { formId })).id).not.toBe(one.id)
  })

  it("takes 5 in a day, also when two are sent at once, and more the next day", async () => {
    const TOO_MANY = "You have sent 5 today. Send more tomorrow."
    const formId = randomUUID()

    await send(who.kwaku, { formId })

    for (let sent = 1; sent < 4; sent += 1) {
      await send(who.kwaku)
    }

    const both = await Promise.allSettled([send(who.kwaku), send(who.kwaku)])

    expect(both.map(({ status }) => status).toSorted()).toEqual([
      "fulfilled",
      "rejected",
    ])
    await expect(send(who.kwaku)).rejects.toThrow(TOO_MANY)
    expect(await rowsBy(who.kwaku)).toHaveLength(5)
    // One that arrived already is no sixth.
    await send(who.kwaku, { formId })

    await expect(
      send(who.kwaku, {}, { now: new Date("2026-12-10T23:59:59Z") })
    ).rejects.toThrow(TOO_MANY)
    await send(who.kwaku, {}, { now: new Date("2026-12-11T00:00:00Z") })
    await send(who.esi)
  })
})

describe("the screenshot", () => {
  it("is refused when it is not a picture of this person for this feedback alone", async () => {
    const used = await addFile(who.kwaku)

    await send(who.kwaku, { fileId: used })

    for (const fileId of [
      used,
      randomUUID(),
      await addFile(who.esi),
      await addFile(who.kwaku, { projectId }),
      await addFile(who.kwaku, { contentType: "image/svg+xml" }),
      await addFile(who.kwaku, { size: 16_777_217 }),
    ]) {
      await expect(send(who.kwaku, { fileId })).rejects.toThrow(
        "Attach the picture again."
      )
    }

    await send(who.kwaku, {
      fileId: await addFile(who.kwaku, { size: 16_777_216 }),
    })
  })

  it("opens for its writer and IMHOGEN's staff, and is not there for anyone else", async () => {
    const { id: feedbackId } = await send(who.kwaku, {
      fileId: await addFile(who.kwaku),
    })

    const { id: without } = await send(who.kwaku)

    const link = (actor: string, id = feedbackId) =>
      screenshotLink({ ctx: ctx(actor), input: { feedbackId: id } })

    for (const actor of [who.kwaku, who.ama]) {
      expect(await link(actor)).toContain("/api/stored-files?open=")
    }

    for (const [actor, id] of [
      [who.esi, feedbackId],
      [finance, feedbackId],
      [who.kwaku, without],
      [who.kwaku, randomUUID()],
      [who.kwaku, "1"],
    ] as const) {
      await expect(link(actor, id)).rejects.toThrow(NOT_FOUND)
    }
  })
})

describe("what staff received", () => {
  const list = (
    change: Partial<Parameters<typeof listReceivedFeedback>[0]["input"]> = {},
    more: { actor?: string; most?: number } = {}
  ) =>
    listReceivedFeedback({
      ctx: ctx(more.actor ?? who.ama),
      input: { search: "", state: "all", role: "all", part: "all", ...change },
      hasQuotes: true,
      most: more.most,
    })

  it("is read by nobody else", async () => {
    const { id } = await send(who.kwaku)

    for (const actor of [who.kwaku, who.akua, finance]) {
      await expect(list({}, { actor })).rejects.toThrow(NOT_FOUND)
      await expect(
        openFeedback({ ctx: ctx(actor), input: { feedbackId: id } })
      ).rejects.toThrow(NOT_FOUND)
      await expect(
        markReviewed({ ctx: ctx(actor), input: { feedbackId: id } })
      ).rejects.toThrow(NOT_FOUND)
      await expect(publish(id, QUOTE, actor)).rejects.toThrow(NOT_FOUND)
    }

    await expect(
      openFeedback({ ctx: ctx(who.ama), input: { feedbackId: "1" } })
    ).rejects.toThrow(NOT_FOUND)
  })

  it("is narrowed by the filters and the search, and the count and sum follow", async () => {
    const { id: first } = await send(who.kwaku, { rating: "5" })

    const { id: second } = await send(
      who.lecturer,
      {
        role: "supervisor",
        part: "research",
        rating: "2",
        worksWell: "",
        toImprove: "100% of the Phones",
      },
      { now: new Date(NOW.getTime() + 1000) }
    )

    await markReviewed({ ctx: ctx(who.ama), input: { feedbackId: first } })

    const found = async (change: Parameters<typeof list>[0]) => {
      const { count, sum, rows } = await list(change)

      return { count, sum, ids: rows.map(({ id }) => id) }
    }

    const one = { count: 1, sum: 5, ids: [first] }
    const two = { count: 1, sum: 2, ids: [second] }

    // The newest first.
    expect(await found({})).toEqual({ count: 2, sum: 7, ids: [second, first] })
    expect(await found({ state: "reviewed" })).toEqual(one)
    expect(await found({ state: "new" })).toEqual(two)
    expect(await found({ role: "student" })).toEqual(one)
    expect(await found({ part: "research" })).toEqual(two)
    expect(await found({ search: "MISSING loads" })).toEqual(one)
    expect(await found({ search: "phones" })).toEqual(two)
    expect(await found({ search: "kwaku" })).toEqual(one)
    expect(await found({ search: "supervisor.cl3@" })).toEqual(two)
    // No sign stands for any letters.
    expect(await found({ search: "0% of" })).toEqual(two)
    expect((await found({ search: "1%s" })).count).toBe(0)

    expect(await list({}, { most: 1 })).toMatchObject({
      count: 2,
      sum: 7,
      rows: [{ id: second }],
    })
  })

  it("is reviewed once, which leaves one line and one less to read", async () => {
    const { id } = await send(who.kwaku)

    expect(await countNewFeedback(database)).toBe(1)

    for (let press = 0; press < 2; press += 1) {
      await markReviewed({ ctx: ctx(who.ama), input: { feedbackId: id } })
    }

    expect(await countNewFeedback(database)).toBe(0)
    expect(await stepsOf(id)).toEqual(["reviewed", "sent"])
  })
})

describe("a quote", () => {
  // From the team's leader, whose supervisor is confirmed.
  async function allowed() {
    await world.makeReady(projectId, who.kwaku, who.lecturer)
    await world.quiet()
    world.transport().sent.length = 0

    return (await send(who.kwaku, { projectId, allowsQuote: true })).id
  }

  it("is published with the words, the institution and who did it, and tells the writer once", async () => {
    const id = await allowed()

    await publish(id)

    expect(await rowOf(id)).toMatchObject({
      quote: SHOWN,
      quoteInstitution: MECHANICAL,
      publishedBy: who.ama,
      reviewedBy: who.ama,
    })
    expect(await stepsOf(id)).toEqual(["published", "quote_allowed", "sent"])

    const beside = `Student, ${MECHANICAL} · Product design`

    expect(await world.bellOf(who.kwaku)).toEqual([
      {
        kind: "quote_published",
        title: "Your words are on the Academy website",
        text: `“${SHOWN}” ${beside}`,
        path: "/feedback/give",
      },
    ])

    const { sent } = world.transport()

    expect(sent).toHaveLength(1)
    expect(sent[0]).toMatchObject({
      to: "student.lead@university.example",
      subject: "Your words are on the Academy website",
    })
    expect(sent[0]!.text).toContain(`“${SHOWN}”`)
    expect(sent[0]!.text).toContain(beside)
    expect(sent[0]!.text).toContain("/feedback/give")

    await expect(publish(id)).rejects.toThrow("A quote is published already.")
    expect(world.transport().sent).toHaveLength(1)
  })

  it("is refused without a permission, with changed words and with half a word", async () => {
    const id = await allowed()

    for (const words of [
      "The checks found two missing loads.",
      "he checks showed us",
      "",
    ]) {
      await expect(publish(id, words)).rejects.toThrow()
    }

    await takeBack(id)
    await expect(publish(id)).rejects.toThrow(
      "The writer does not allow a quote."
    )
    expect((await rowOf(id)).quote).toBeNull()
    expect(await world.bellOf(who.kwaku)).toEqual([])
  })

  it("is refused from one's own feedback", async () => {
    const id = await allowed()

    await database
      .insert(personCompanyRoles)
      .values({ personId: who.kwaku, role: "IMHOGEN" })

    await expect(publish(id, QUOTE, who.kwaku)).rejects.toThrow(
      "You cannot publish a quote from your own feedback."
    )
  })

  it("needs a confirmed supervisor behind a student", async () => {
    const { id } = await send(who.kwaku, { projectId, allowsQuote: true })

    await expect(publish(id)).rejects.toThrow(
      "The team's supervisor is not confirmed yet."
    )
    expect(
      await openFeedback({
        ctx: ctx(who.ama),
        input: { feedbackId: id },
        hasQuotes: true,
      })
    ).toMatchObject({
      quote: { whyNot: "The team's supervisor is not confirmed yet." },
    })
  })

  it("needs a supervisor to be the confirmed one of that project", async () => {
    await allowed()

    const { id: theirs } = await send(who.lecturer, {
      role: "supervisor",
      projectId,
      allowsQuote: true,
    })

    await giveRole(who.akua, "SUP")

    const { id: another } = await send(who.akua, {
      role: "supervisor",
      projectId,
      allowsQuote: true,
    })

    await publish(theirs)
    await expect(publish(another)).rejects.toThrow(
      "The writer is not the confirmed supervisor of this project."
    )
  })

  it("needs a contact to be one still, and names their department", async () => {
    const contact = {
      role: "department_contact",
      groupId: who.mechanical,
      allowsQuote: true,
    }

    const { id } = await send(who.akua, contact)
    const { id: later } = await send(who.akua, contact)

    await publish(id)
    expect((await rowOf(id)).quoteInstitution).toBe(MECHANICAL)

    await database
      .update(supervisorContacts)
      .set({ removedAt: NOW, removedBy: who.ama })
    await expect(publish(later)).rejects.toThrow(
      "The writer is no longer a contact there."
    )
  })

  it("has no institution for a name the team typed, and says Independent team for one", async () => {
    for (const [form, institution] of [
      [{ group: "Physics Club" }, null],
      [{ teamKind: "independent", group: "" }, "Independent team"],
    ] as const) {
      await world.setWorkspace(who.workspace, { plan: "studio_ai" })

      const id = await world.start(who.kwaku, who.workspace, form)

      const { id: feedbackId } = await send(who.kwaku, {
        projectId: id,
        allowsQuote: true,
      })

      const { quote } = await openFeedback({
        ctx: ctx(who.ama),
        input: { feedbackId },
        hasQuotes: true,
      })

      expect(quote!.beside).toBe(
        institution === null
          ? "Student · Product design"
          : `Student, ${institution} · Product design`
      )
    }
  })

  it("is gone at once when the writer takes the permission back, and never comes back by itself", async () => {
    const id = await allowed()

    await publish(id)
    await expect(takeBack(id, who.esi)).rejects.toThrow(NOT_FOUND)
    await takeBack(id)

    const gone = { quote: null, quoteInstitution: null, publishedBy: null }

    expect(await rowOf(id)).toMatchObject({ ...gone, allowsQuote: false })

    await expect(allow(id, who.ama)).rejects.toThrow(NOT_FOUND)
    await allow(id)
    expect(await rowOf(id)).toMatchObject({ ...gone, allowsQuote: true })

    await publish(id)
    expect((await rowOf(id)).quote).toBe(SHOWN)
    // Published a second time, the writer is told a second time.
    expect(world.transport().sent).toHaveLength(2)
  })

  it("never stands without a yes when both are pressed at once", async () => {
    const id = await allowed()

    await Promise.allSettled([publish(id), takeBack(id)])
    expect(await rowOf(id)).toMatchObject({ allowsQuote: false, quote: null })
  })

  it("is taken off by staff, and the permission stays", async () => {
    const id = await allowed()

    await publish(id)
    await takeQuoteOff({
      ctx: ctx(who.ama),
      input: { feedbackId: id },
      hasQuotes: true,
    })

    expect(await rowOf(id)).toMatchObject({ allowsQuote: true, quote: null })
    expect((await stepsOf(id))[0]).toBe("taken_off")
  })

  it("is not allowed without what works well, or a project or group", async () => {
    for (const change of [
      { projectId, worksWell: "", toImprove: "The list" },
      { projectId: "" },
    ]) {
      await expect(
        send(who.kwaku, { allowsQuote: true, ...change })
      ).rejects.toThrow("A quote needs")

      const { id } = await send(who.kwaku, change)

      await expect(allow(id)).rejects.toThrow("A quote needs")
    }
  })

  it("is refused by the database without a permission", async () => {
    const id = await allowed()

    await publish(id)
    await expect(
      database
        .update(appFeedback)
        .set({ allowsQuote: false })
        .where(eq(appFeedback.id, id))
    ).rejects.toMatchObject({
      cause: { constraint: "app_feedback_quote" },
    })
  })
})

describe("while quotes are off", () => {
  it("every step about one is refused, and nothing that is read speaks of one", async () => {
    await expect(
      send(who.kwaku, { projectId, allowsQuote: true }, { hasQuotes: false })
    ).rejects.toThrow("A quote needs")

    // One from a time when they were on.
    await world.makeReady(projectId, who.kwaku, who.lecturer)

    const { id: feedbackId } = await send(who.kwaku, {
      projectId,
      allowsQuote: true,
    })

    await publish(feedbackId)

    const hasQuotes = false
    const staff = { ctx: ctx(who.ama), input: { feedbackId }, hasQuotes }
    const writer = { ctx: ctx(who.kwaku), input: { feedbackId }, hasQuotes }

    for (const step of [
      () => allowQuote(writer),
      () => takeQuoteBack(writer),
      () => takeQuoteOff(staff),
      () => publishQuote({ ...staff, input: { feedbackId, quote: QUOTE } }),
    ]) {
      await expect(step()).rejects.toThrow(NOT_FOUND)
    }

    const opened = await openFeedback(staff)

    expect(opened.state).toBe("reviewed")
    expect(opened.quote).toBeUndefined()
    expect(opened.history.map(({ action }) => action)).toEqual(["sent"])
    expect((await listOwnFeedback(writer))[0]!.quote).toBeUndefined()
  })
})

it("keeps the history of each feedback apart", async () => {
  const { id } = await send(who.kwaku)

  await send(who.esi)

  expect(
    await database
      .select({ actorId: appFeedbackHistory.actorId })
      .from(appFeedbackHistory)
      .where(
        and(
          eq(appFeedbackHistory.feedbackId, id),
          eq(appFeedbackHistory.action, "sent")
        )
      )
  ).toEqual([{ actorId: who.kwaku }])
})
