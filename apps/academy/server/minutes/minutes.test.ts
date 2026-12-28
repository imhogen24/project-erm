import type { JsonObject } from "@imhogen/engine/db/schema"
import { listTools } from "@imhogen/engine/tools/registry"
import { eq } from "drizzle-orm"
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest"

import { minutesForms } from "@/db/minutes-lists"
import {
  meetingMinutes,
  minutesItems,
  personProjectRoles,
  phaseSignatures,
  supervisorRequests,
} from "@/db/schema"
import { tableOf } from "@/lib/gate"
import { blankPage } from "@/lib/minutes/blank-page"
import { minutesProblems } from "@/lib/minutes/problems"
import { checkLink, rowLink, screenLink } from "@/lib/minutes/record-link"
import { DESIGN_BRIEF, MASTER_SPEC } from "@/lib/tool-id"
import { refused, type Team } from "@/server/phases/testing"
import { closeProject } from "@/server/projects/close-project"

import { createMinutes } from "./create-minutes"
import { saveMinutes } from "./save-minutes"
import { createMinutesWorld } from "./testing"

vi.setConfig({ testTimeout: 40_000 })

const world = createMinutesWorld()

const { database, ctx, joinAs, startMinutes, readOne, write, list, remove } =
  world

const NOT_THERE = "These minutes are not there."

const ONLY_READS = "You can only read minutes on this project."

const NOT_FOUND = "Page not found"

const FINAL = "This project has its final approval, so it cannot change."

const CLOSED = "This project is closed."

const TAKES_NONE = "This phase takes no new minutes."

const WRONG_ID = "The app gives these IDs. Reload the page."

let team: Team

beforeEach(async () => {
  team = await world.setUp()
})

afterAll(async () => {
  await database.pool.end()
})

const idsIn = async (minutesId: string, table: string) =>
  tableOf((await readOne(team, team.kwaku, minutesId)).values, table).map(
    ({ id }) => id
  )

const titlesFor = async (actor: string) =>
  (await list(team, actor)).minutes.map(({ title }) => title)

const unconfirm = () =>
  database
    .update(supervisorRequests)
    .set({ status: "refused", reason: "Not a lecturer" })
    .where(eq(supervisorRequests.projectId, team.id))

const close = () =>
  closeProject({
    ctx: ctx(team.kwaku),
    input: { projectId: team.id, reason: "The team stopped." },
  })

const finish = (minutesId: string) =>
  database
    .update(meetingMinutes)
    .set({
      state: "finalized",
      finalizedBy: team.kwaku,
      finalizedAt: new Date(),
    })
    .where(eq(meetingMinutes.id, minutesId))

describe("a new draft", () => {
  it("starts with the team, today, the leader and whoever started it", async () => {
    const id = await startMinutes(team, team.esi, { zone: "Asia/Tokyo" })
    const { values, state, place } = await readOne(team, team.abena, id)

    expect({ state, place }).toEqual({
      state: "draft",
      place: "P1 Brief and specifications",
    })
    expect(values).toMatchObject({
      title: "Blank page",
      zone: "Asia/Tokyo",
      facilitator: team.kwaku,
      noteTaker: team.esi,
      recordingAgreed: false,
      attendance: [
        { name: team.kwaku, role: "Project Lead" },
        { name: team.esi, role: "Design Lead" },
        { name: team.abena, role: "Analysis & Simulation Engineer" },
        { name: team.lecturer, role: "Supervisor" },
      ],
    })
    expect(values).not.toHaveProperty("start")
    expect(tableOf(values, "attendance")[0]).not.toHaveProperty("attendance")
  })

  it("has today's date where the meeting is", async () => {
    const { id } = await createMinutes({
      ctx: ctx(team.kwaku),
      input: {
        projectId: team.id,
        workbook: "02A",
        form: "MIN_BLANK_PAD",
        zone: "Asia/Tokyo",
      },
      now: new Date("2027-01-10T20:00:00Z"),
    })

    expect((await readOne(team, team.kwaku, id)).values.date).toBe("2027-01-11")
  })

  it("takes a title, a date, times and a zone, and Ghana's zone for an unknown one", async () => {
    const id = await startMinutes(team, team.kwaku, {
      title: "Weekly",
      date: "2027-02-01",
      start: "09:00",
      end: "10:00",
      zone: "Mars/Base",
    })

    expect((await readOne(team, team.kwaku, id)).values).toMatchObject({
      title: "Weekly",
      date: "2027-02-01",
      start: "09:00",
      end: "10:00",
      zone: "Africa/Accra",
    })
  })

  it("is refused with a date or a title that is none", async () => {
    for (const wrong of [
      { date: "tomorrow" },
      { start: "25:00" },
      { title: "x".repeat(201) },
    ]) {
      expect(await refused(startMinutes(team, team.kwaku, wrong))).not.toBe(
        "it was not refused"
      )
    }

    expect(await titlesFor(team.kwaku)).toEqual([])
  })

  it("belongs to a phase that is open or in review, and to no other", async () => {
    await world.setPhase(team, "02A", "in_review")
    await startMinutes(team, team.kwaku)

    for (const state of ["approved", "skipped"] as const) {
      await world.setPhase(team, "02A", state)
      expect(await refused(startMinutes(team, team.kwaku))).toBe(TAKES_NONE)
    }

    expect(
      await refused(startMinutes(team, team.kwaku, { workbook: "02B" }))
    ).toBe(TAKES_NONE)
  })

  it("belongs to Project setup until the first phase opens", async () => {
    expect(
      await refused(startMinutes(team, team.kwaku, { workbook: null }))
    ).toBe("The setup is done. Write these minutes in a phase.")

    await database.pool.query("DELETE FROM project_phases")

    const id = await startMinutes(team, team.kwaku, { workbook: null })

    expect((await list(team, team.kwaku)).startsOn).toBeNull()
    await world.setPhase(team, "02A", "open")
    // It can still be written after that.
    await write(team, team.kwaku, id, { title: "First meeting" })
    expect(await titlesFor(team.kwaku)).toEqual(["First meeting"])
  })
})

describe("who reads and writes", () => {
  it("is every student, the confirmed supervisor, a co-supervisor and the mentor", async () => {
    const mentor = await joinAs(team, "Ing. Kojo Antwi", "Mentor")

    const coSupervisor = await joinAs(team, "Dr. Yaw Boadu", "CoSupervisor")

    const others = await Promise.all(
      (["CA", "TE"] as const).map((role) => joinAs(team, `A ${role}`, role))
    )

    const writers = [
      team.kwaku,
      team.esi,
      team.abena,
      ...others,
      team.lecturer,
      coSupervisor,
      mentor,
    ]

    for (const [index, actor] of writers.entries()) {
      const id = await startMinutes(team, actor, { title: `By ${index}` })

      await write(team, actor, id, { recordingAgreed: true })
      expect((await readOne(team, actor, id)).canWrite).toBe(true)
      expect((await list(team, actor)).places.at(-1)?.takesNew).toBe(true)
      expect(await titlesFor(actor)).toHaveLength(index + 1)
    }
  })

  it("names a co-supervisor by the word for the role, never its key", async () => {
    const coSupervisor = await joinAs(team, "Dr. Yaw Boadu", "CoSupervisor")
    const id = await startMinutes(team, team.kwaku, { title: "Huddle" })
    const { noteTakers } = await readOne(team, team.kwaku, id)

    expect(noteTakers).toContainEqual({
      id: coSupervisor,
      label: "Dr. Yaw Boadu (Co-supervisor)",
    })
    expect(noteTakers.map(({ label }) => label)).toContain("Kwaku Boateng (PL)")
  })

  it.each(["an observer", "a supervisor who is not confirmed"])(
    "is not %s, who gets no draft and reads only finished minutes",
    async (who) => {
      const draft = await startMinutes(team, team.kwaku, { title: "Draft" })
      const done = await startMinutes(team, team.kwaku, { title: "Done" })

      await finish(done)

      const actor =
        who === "an observer"
          ? await joinAs(team, "Kofi Asante", "Observer")
          : team.lecturer

      if (actor === team.lecturer) {
        await unconfirm()
      }

      const shown = await list(team, actor)

      expect(shown.minutes.map(({ title }) => title)).toEqual(["Done"])
      expect(JSON.stringify(shown)).not.toContain(draft)
      expect(shown.places.some(({ takesNew }) => takesNew)).toBe(false)
      expect(await refused(readOne(team, actor, draft))).toBe(NOT_THERE)
      expect(await readOne(team, actor, done)).toMatchObject({
        canWrite: false,
        canDelete: false,
      })

      expect(await refused(startMinutes(team, actor))).toBe(ONLY_READS)
      expect(
        await refused(write(team, actor, draft, { title: "Mine" }, team.kwaku))
      ).toBe(ONLY_READS)
      expect(await refused(remove(team, actor, draft))).toBe(ONLY_READS)
    }
  )

  it("is nobody else, IMHOGEN's staff included", async () => {
    const id = await startMinutes(team, team.kwaku)

    for (const actor of [team.ama, team.yaw, team.akua]) {
      expect(await refused(list(team, actor))).toBe(NOT_FOUND)
      expect(await refused(readOne(team, actor, id))).toBe(NOT_FOUND)
      expect(await refused(startMinutes(team, actor))).toBe(NOT_FOUND)
      expect(
        await refused(write(team, actor, id, { title: "Mine" }, team.kwaku))
      ).toBe(NOT_FOUND)
      expect(await refused(remove(team, actor, id))).toBe(NOT_FOUND)
    }
  })

  it("refuses minutes of another project, a wrong ID and one that is none", async () => {
    await world.setWorkspace(team.workspace, { plan: "studio_ai" })

    const other = { id: await world.start(team.kwaku, team.workspace) }

    await world.setPhase(other, "02A", "open")

    const id = await startMinutes(other, team.kwaku)
    const wrong = crypto.randomUUID()

    for (const minutesId of [id, wrong, "none"]) {
      expect(await refused(readOne(team, team.kwaku, minutesId))).toBe(
        NOT_THERE
      )
      expect(await refused(remove(team, team.kwaku, minutesId))).toBe(NOT_THERE)
      expect(
        await refused(
          saveMinutes({
            ctx: ctx(team.kwaku),
            input: {
              projectId: team.id,
              minutesId,
              values: {},
              expectedSavedAt: new Date(),
            },
          })
        )
      ).toBe(NOT_THERE)
    }

    expect((await readOne(other, team.kwaku, id)).values.title).toBe(
      "Blank page"
    )
  })

  it("deletes a draft only as whoever started it or the leader", async () => {
    const byEsi = await startMinutes(team, team.esi, { title: "One" })
    const another = await startMinutes(team, team.esi, { title: "Two" })

    expect((await readOne(team, team.abena, byEsi)).canDelete).toBe(false)
    expect(await refused(remove(team, team.abena, byEsi))).toBe(
      "Only whoever started these minutes and the Project Lead can delete them."
    )
    await remove(team, team.esi, byEsi)
    await remove(team, team.kwaku, another)
    expect(await titlesFor(team.kwaku)).toEqual([])
  })

  it("changes no finished minutes", async () => {
    const id = await startMinutes(team, team.kwaku)

    await finish(id)

    for (const change of [
      () => write(team, team.kwaku, id, { title: "Later" }),
      () => remove(team, team.kwaku, id),
    ]) {
      expect(await refused(change())).toBe(
        "These minutes are final. Add a correction."
      )
    }
  })
})

describe("saving", () => {
  const notes: JsonObject[] = [
    { topic: "One", minutes: 15, notes: "Fits" },
    { topic: "Two", minutes: 15 },
    { topic: "Three" },
  ]

  it("gives IDs that never change and are never given again, in each set of minutes", async () => {
    const id = await startMinutes(team, team.kwaku)

    const { givenIds } = await write(team, team.kwaku, id, {
      notes,
      decisions: [{ decision: "Lock it" }],
      parked: [{ topic: "Colour" }],
      tasks: [{ action: "Revise" }],
    })

    expect(givenIds).toEqual({
      notes: ["PAD-01", "PAD-02", "PAD-03"],
      decisions: ["DEC-01"],
      parked: ["PRK-01"],
      tasks: ["ACT-01"],
    })

    const [one, , three] = tableOf(
      (await readOne(team, team.kwaku, id)).values,
      "notes"
    )

    await write(team, team.kwaku, id, { notes: [one!, three!] })
    await write(team, team.kwaku, id, { notes: [one!, three!, {}] })
    expect(await idsIn(id, "notes")).toEqual(["PAD-01", "PAD-03", "PAD-04"])

    // The last one, too, and in the tables of their own.
    await write(team, team.kwaku, id, { notes: [one!], tasks: [] })
    await write(team, team.kwaku, id, {
      notes: [one!, {}],
      tasks: [{ action: "Again" }],
    })
    expect(await idsIn(id, "notes")).toEqual(["PAD-01", "PAD-05"])
    expect(await idsIn(id, "tasks")).toEqual(["ACT-02"])

    const other = await startMinutes(team, team.kwaku)

    await write(team, team.kwaku, other, { notes: [{ topic: "One" }] })
    expect(await idsIn(other, "notes")).toEqual(["PAD-01"])
  })

  it.each([
    ["an invented ID", [{ id: "PAD-09", topic: "One" }]],
    [
      "one twice",
      [
        { id: "PAD-01", topic: "One" },
        { id: "PAD-01", topic: "Two" },
      ],
    ],
  ])("refuses %s", async (_name, wrong) => {
    const id = await startMinutes(team, team.kwaku)

    await write(team, team.kwaku, id, { notes: [notes[0]!] })
    expect(
      await refused(write(team, team.kwaku, id, { notes: wrong }))
    ).toContain(WRONG_ID)
    expect(await idsIn(id, "notes")).toEqual(["PAD-01"])
  })

  it("refuses an older copy and changes nothing", async () => {
    const id = await startMinutes(team, team.kwaku)
    const older = await world.valuesNow(team, team.esi, id)

    await write(team, team.kwaku, id, { title: "Mine" })

    const save = (title: string) =>
      saveMinutes({
        ctx: ctx(team.esi),
        input: {
          projectId: team.id,
          minutesId: id,
          values: { ...older.values, title },
          expectedSavedAt: older.savedAt,
        },
      })

    expect(await refused(save("Theirs"))).toBe(
      "Someone else saved these minutes. Reload to see their changes."
    )
    expect(await titlesFor(team.kwaku)).toEqual(["Mine"])
  })

  it("lets only one of two saves at the same moment through", async () => {
    const id = await startMinutes(team, team.kwaku)

    const said = await Promise.all(
      [team.kwaku, team.esi].map(async (actor, index) => {
        const { values, savedAt } = await world.valuesNow(team, actor, id)

        return () =>
          refused(
            saveMinutes({
              ctx: ctx(actor),
              input: {
                projectId: team.id,
                minutesId: id,
                values: { ...values, title: `Save ${index}` },
                expectedSavedAt: savedAt,
              },
            })
          )
      })
    ).then((saves) => Promise.all(saves.map((save) => save())))

    expect(said.toSorted()).toEqual([
      "Someone else saved these minutes. Reload to see their changes.",
      "it was not refused",
    ])
  })

  it("saves what is wrong at once, and says so again when it is read", async () => {
    const id = await startMinutes(team, team.kwaku)

    await write(team, team.kwaku, id, {
      date: "2026-11-28",
      start: "11:00",
      end: "10:00",
      notes: [{ topic: "One", minutes: 0 }],
      recordingLink: "http://meet.example",
      tasks: [{ action: "Revise", dueDate: "2026-11-27" }],
      parked: [{ topic: "Colour", targetDate: "2026-11-27" }],
    })

    const { values } = await readOne(team, team.kwaku, id)

    expect(
      minutesProblems(blankPage, values).map(({ field }) => field)
    ).toEqual([
      "end",
      "notes",
      "recordingLink",
      "recordingAgreed",
      "parked",
      "tasks",
    ])

    // An empty one is a draft too.
    await write(team, team.kwaku, id, {
      ...Object.fromEntries(
        ["title", "zone", "facilitator", "noteTaker"].map((key) => [key, ""])
      ),
      notes: [],
    })
    expect(await titlesFor(team.kwaku)).toEqual([""])
  })

  it.each<[string, JsonObject]>([
    ["a field that is not on the form", { signature: "Esi" }],
    ["a total", { present: "9 of 9 present" }],
    ["the highest number given", { lastNote: 0 }],
    ["a title that is too long", { title: "x".repeat(201) }],
    ["a zone that is none", { zone: "Mars/Base" }],
    ["a day that is none", { date: "2026-02-31" }],
    ["a status that is none", { tasks: [{ action: "A", status: "Done" }] }],
    ["a link that is none", { tasks: [{ action: "A", link: "toString" }] }],
    [
      "a screen of a phase that has not opened",
      { decisions: [{ decision: "A", link: screenLink("02B-P3a") }] },
    ],
  ])("refuses %s", async (_name, change) => {
    const id = await startMinutes(team, team.kwaku)

    expect(await refused(write(team, team.kwaku, id, change))).not.toBe(
      "it was not refused"
    )
    expect(await titlesFor(team.kwaku)).toEqual(["Blank page"])
  })

  it("lets only the people each list has be picked, and keeps one who left", async () => {
    const mentor = await joinAs(team, "Ing. Kojo Antwi", "Mentor")
    const observer = await joinAs(team, "Kofi Asante", "Observer")
    const id = await startMinutes(team, team.kwaku)

    const task = (assignee: string) => ({
      tasks: [{ action: "Revise", assignee }],
    })

    await write(team, team.kwaku, id, {
      noteTaker: mentor,
      facilitator: team.lecturer,
    })

    const wrongs: JsonObject[] = [
      { facilitator: mentor },
      { noteTaker: observer },
      { noteTaker: team.yaw },
      task(mentor),
      { parked: [{ topic: "Colour", owner: observer }] },
    ]

    for (const wrong of wrongs) {
      expect(await refused(write(team, team.kwaku, id, wrong))).toContain(
        "Pick someone from the list."
      )
    }

    await write(team, team.kwaku, id, {
      ...task(team.abena),
      facilitator: team.abena,
    })
    await database
      .delete(personProjectRoles)
      .where(eq(personProjectRoles.personId, team.abena))
    await write(team, team.kwaku, id, { title: "Without her" })

    const { values, members, others } = await readOne(team, team.kwaku, id)

    expect(values).toMatchObject({
      facilitator: team.abena,
      tasks: [{ assignee: team.abena }],
    })
    expect(members.map((each) => each.id)).not.toContain(team.abena)
    expect(others).toContainEqual({ id: team.abena, label: "Abena Darkoa" })
  })

  it("keeps the attendance as it was made", async () => {
    const observer = await joinAs(team, "Kofi Asante", "Observer")
    const id = await startMinutes(team, team.kwaku)

    const attendance = async () =>
      tableOf((await readOne(team, team.kwaku, id)).values, "attendance")

    const rows = await attendance()

    await write(team, team.kwaku, id, {
      attendance: [
        ...rows.map((row) => ({ ...row, role: "King" })),
        { name: observer, attendance: "Present" },
        { name: "Nana Adjei", role: "Stakeholder (Co-op Operator)" },
      ],
    })

    const added = await attendance()

    expect(added.map(({ role }) => role)).toEqual([
      ...rows.map(({ role }) => role),
      "Observer",
      "Stakeholder (Co-op Operator)",
    ])

    // Added ones can go, and nobody from the team while they are on the project.
    await write(team, team.kwaku, id, { attendance: rows })

    const without = rows.filter(({ name }) => name !== team.abena)

    expect(
      await refused(write(team, team.kwaku, id, { attendance: without }))
    ).toContain("Someone from the team can be removed only once they left.")
    expect(
      await refused(
        write(team, team.kwaku, id, { attendance: [...rows, rows[0]!] })
      )
    ).toContain("This person is in the list already.")
    expect(
      await refused(
        write(team, team.kwaku, id, {
          attendance: [...rows, { name: team.yaw }],
        })
      )
    ).toContain("Pick someone from the list, or type a name.")

    await database
      .delete(personProjectRoles)
      .where(eq(personProjectRoles.personId, team.abena))
    expect((await readOne(team, team.kwaku, id)).staying).not.toContain(
      team.abena
    )
    await write(team, team.kwaku, id, { attendance: without })
    expect(await attendance()).toHaveLength(3)
  })

  it("remembers when a task was resolved", async () => {
    const id = await startMinutes(team, team.kwaku)

    const set = async (status: string, title: string) => {
      const [task] = tableOf(
        (await readOne(team, team.kwaku, id)).values,
        "tasks"
      )

      await write(team, team.kwaku, id, {
        title,
        tasks: [{ action: "Revise", ...task, status }],
      })

      const [item] = await database.select().from(minutesItems)

      return item!.resolvedAt
    }

    expect(await set("Open", "One")).toBeNull()

    const resolved = await set("Resolved", "Two")

    expect(resolved).toBeInstanceOf(Date)
    expect(await set("Resolved", "Three")).toEqual(resolved)
    expect(await set("In progress", "Four")).toBeNull()
  })

  it("writes the audit log of a create, a change and a delete, and nothing for the same again", async () => {
    const id = await startMinutes(team, team.kwaku)
    const made = await world.auditOf(team)

    expect(made).toContainEqual(
      expect.objectContaining({
        field: `minutes.${id}`,
        action: "created",
        newValue: { form: "MIN_BLANK_PAD", workbook: "02A", state: "draft" },
      })
    )

    await write(team, team.esi, id, { title: "Weekly" })
    await write(team, team.esi, id, {})

    // By their IDs, because the log is read in no particular order.
    const before = new Set(made.map((line) => line.id))

    const changed = (await world.auditOf(team)).filter(
      (line) => !before.has(line.id)
    )

    expect(changed).toMatchObject([
      {
        field: `minutes.${id}.title`,
        actorId: team.esi,
        oldValue: "Blank page",
        newValue: "Weekly",
      },
    ])

    await remove(team, team.kwaku, id)
    expect(
      (await world.auditOf(team)).filter(({ newValue }) => newValue === null)
    ).toMatchObject([{ field: `minutes.${id}`, oldValue: { title: "Weekly" } }])
  })
})

describe("the record pick", () => {
  const specification = rowLink(MASTER_SPEC, "specifications", "DS-014")

  it("offers the screens, their rows and the checks of the phases that opened", async () => {
    await world.complete(team)

    const id = await startMinutes(team, team.kwaku)
    const { targets } = await readOne(team, team.kwaku, id)
    const of = (link: string) => targets.find((target) => target.link === link)

    expect(of(screenLink(MASTER_SPEC))).toEqual({
      link: screenLink(MASTER_SPEC),
      name: "P1.6 Master Design Spec",
      path: `/projects/${team.id}/tools/${MASTER_SPEC}`,
    })
    expect(of(specification)).toMatchObject({
      name: "P1.6 · DS-014",
      words: expect.stringMatching(/\w/),
      path: `/projects/${team.id}/tools/${MASTER_SPEC}`,
    })
    expect(of(checkLink("02A", "G-1.3"))).toMatchObject({
      name: "G-1.3",
      path: `/projects/${team.id}/phases/02A`,
    })
    expect(targets.some(({ name }) => name.startsWith("P3a"))).toBe(false)
  })

  it("keeps the name of a row that is gone, and lets it stay", async () => {
    await world.complete(team)

    const id = await startMinutes(team, team.kwaku)

    await write(team, team.kwaku, id, {
      notes: [{ topic: "Drum", link: specification }],
      decisions: [{ decision: "Lock it", link: specification }],
    })
    await world.edit(team, team.kwaku, MASTER_SPEC, (payload) => ({
      ...payload,
      specifications: tableOf(payload, "specifications").filter(
        (row) => row.id !== "DS-014"
      ),
    }))
    await write(team, team.kwaku, id, { title: "Later" })

    const { targets, linkNames, values } = await readOne(team, team.kwaku, id)

    expect(targets.some(({ link }) => link === specification)).toBe(false)
    expect(linkNames).toEqual({ [specification]: "P1.6 · DS-014" })
    expect(values).toMatchObject({
      notes: [{ link: specification }],
      decisions: [{ link: specification }],
    })

    // It cannot be picked anew.
    const other = await startMinutes(team, team.kwaku)

    expect(
      await refused(
        write(team, team.kwaku, other, {
          decisions: [{ decision: "Lock it", link: specification }],
        })
      )
    ).toContain("Pick a record from the list.")
  })
})

describe("the phases", () => {
  it("lists the minutes of each, the newest meeting first, with their open tasks", async () => {
    const day = (date: string, title: string) =>
      startMinutes(team, team.kwaku, { date, title })

    const first = await day("2027-01-05", "First")

    await day("2027-01-12", "Second")
    await write(team, team.kwaku, first, {
      tasks: [
        { action: "A", status: "Open" },
        { action: "B", status: "Resolved" },
        { action: "C", status: "In progress" },
        { status: "Open" },
      ],
    })

    const { minutes, places } = await list(team, team.kwaku)

    expect(minutes).toMatchObject([
      { title: "Second", openTasks: 0, workbook: "02A" },
      {
        title: "First",
        openTasks: 2,
        form: "Blank page",
        state: "draft",
        date: "2027-01-05",
      },
    ])
    expect(places).toMatchObject([
      { workbook: null, name: "Project setup", takesNew: false },
      {
        workbook: "02A",
        name: "P1 Brief and specifications",
        takesNew: true,
      },
    ])
  })

  it("starts on the phase of the page behind, or else on the one that opened last", async () => {
    await world.setPhase(team, "02A", "approved")
    await world.setPhase(team, "02B", "open")

    const startsOn = async (behind?: { workbook?: string; toolId?: string }) =>
      (await list(team, team.kwaku, behind)).startsOn

    expect(await startsOn()).toBe("02B")
    expect(await startsOn({ toolId: DESIGN_BRIEF })).toBe("02A")
    expect(await startsOn({ workbook: "02A" })).toBe("02A")
    // One that has not opened, and one that is none.
    expect(await startsOn({ workbook: "02C" })).toBe("02B")
    expect(await startsOn({ toolId: "none" })).toBe("02B")
  })

  it("leaves a signed phase signed, and its records alone", async () => {
    await world.complete(team)
    await world.signAll(team)

    const before = {
      signatures: await database.select().from(phaseSignatures),
      records: await world.records(team),
      state: await world.phaseState(team),
    }

    const id = await startMinutes(team, team.kwaku)

    await write(team, team.kwaku, id, { notes: [{ topic: "One" }] })
    await remove(team, team.kwaku, id)
    expect(before.signatures).toHaveLength(3)
    expect({
      signatures: await database.select().from(phaseSignatures),
      records: await world.records(team),
      state: await world.phaseState(team),
    }).toEqual(before)
    // The signatures still count, so the phase can be submitted.
    await world.submit(team, team.kwaku)
  })

  it.each(["approved", "skipped", "in_review"] as const)(
    "lets a draft be written after its phase is %s",
    async (state) => {
      const id = await startMinutes(team, team.kwaku)

      await world.setPhase(team, "02A", state)
      await write(team, team.kwaku, id, { title: "The last words" })
      expect(await titlesFor(team.esi)).toEqual(["The last words"])
    }
  )

  it.each([
    [
      "the last phase is approved",
      FINAL,
      () => world.setPhase(team, "02G", "approved"),
    ],
    ["the project is closed", CLOSED, close],
  ])("lets nothing be written once %s", async (_name, message, end) => {
    const id = await startMinutes(team, team.kwaku)

    await end()

    for (const change of [
      () => startMinutes(team, team.kwaku),
      () => write(team, team.kwaku, id, { title: "Later" }),
      () => remove(team, team.kwaku, id),
    ]) {
      expect(await refused(change())).toBe(message)
    }

    expect(await readOne(team, team.esi, id)).toMatchObject({
      canWrite: false,
      canDelete: false,
      values: { title: "Blank page" },
    })
    expect(
      (await list(team, team.kwaku)).places.some(({ takesNew }) => takesNew)
    ).toBe(false)
  })

  it("hides the minutes of a phase a new route takes away until it opens again", async () => {
    const id = await startMinutes(team, team.kwaku, { title: "Kept" })

    await world.changeRoute(team, "existing_process", "AC-PR-A")
    expect(await titlesFor(team.kwaku)).toEqual([])
    expect(await refused(readOne(team, team.kwaku, id))).toBe(NOT_THERE)

    await world.changeRoute(team, "machine", "AC-PD")
    await world.setPhase(team, "02A", "open")
    expect(await titlesFor(team.kwaku)).toEqual(["Kept"])
    await write(team, team.kwaku, id, { title: "Still kept" })
  })
})

describe("a form", () => {
  it("is no screen of a phase and is not registered", async () => {
    const tools = listTools().map(({ id }) => id)
    const { screens } = await world.view(team, team.kwaku)

    expect(tools).toContain(MASTER_SPEC)

    for (const code of minutesForms) {
      expect(tools).not.toContain(code)
      expect(JSON.stringify(screens)).not.toContain(code)
    }
  })
})
