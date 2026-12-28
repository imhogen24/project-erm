import { readFile } from "node:fs/promises"

import { recordComments } from "@imhogen/engine/db/schema"
import { and, eq } from "drizzle-orm"
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest"

import {
  files,
  personProfiles,
  personProjectRoles,
  phaseSubmissions,
  portfolioPictures,
  projectDetails,
  supervisorGroups,
} from "@/db/schema"
import { refused } from "@/server/phases/testing"
import { notConfirmedYet } from "@/server/projects/project-errors"

import { saveAbout, savePictures } from "./edit-portfolio"
import { hideMyName, showMyName } from "./portfolio-names"
import {
  readPublicPicture,
  readPublicPortfolio,
  wayBackTo,
} from "./public-portfolio"
import { readPortfolio } from "./read-portfolio"
import { sharePortfolio, stopSharing } from "./share-portfolio"
import { createPortfolioWorld, SECRETS, type FinishedTeam } from "./testing"

vi.setConfig({ testTimeout: 60_000, hookTimeout: 60_000 })

const world = createPortfolioWorld()

const { database, ctx } = world

const NOT_THERE = "Page not found"

let team: FinishedTeam

let code: string

let picture: string

async function begin(how: Parameters<typeof world.finished>[0] = {}) {
  team = await world.finished(how)
  code = (await world.portfolioOf(team.id))!.code
  await savePictures({
    ctx: ctx(team.kwaku),
    input: {
      projectId: team.id,
      revision: 1,
      pictures: [{ picture: team.diagram.image, caption: "The boundary" }],
    },
  })
  picture = (
    await database.select({ id: portfolioPictures.id }).from(portfolioPictures)
  )[0]!.id
}

beforeEach(() => begin())

afterAll(async () => {
  await database.pool.end()
})

const page = (viewer?: string, at = code) =>
  readPublicPortfolio({ database, viewer, code: at })

const image = (viewer?: string, at = code, id = picture) =>
  readPublicPicture({ database, viewer, code: at, id })

const by = (actor: string) => ({
  ctx: ctx(actor),
  input: { projectId: team.id },
})

describe("who can open the page and its picture", () => {
  it("while it is private: only whoever has a role on the project", async () => {
    // IMHOGEN's staff hold no role on a project.
    for (const viewer of [undefined, team.outsider, team.staff]) {
      expect(await refused(page(viewer))).toBe(NOT_THERE)
      expect(await refused(image(viewer))).toBe(NOT_THERE)
      expect(await refused(wayBackTo({ database, viewer, code }))).toBe(
        NOT_THERE
      )
    }

    for (const viewer of [
      team.kwaku,
      team.esi,
      team.lecturer,
      team.observer,
      team.mentor,
    ]) {
      expect(await page(viewer)).toMatchObject({ isPrivate: true })
      expect((await image(viewer)).length).toBeGreaterThan(0)
    }
  })

  it("while it is shared: anyone, and after it was stopped nobody else", async () => {
    await sharePortfolio(by(team.kwaku))

    for (const viewer of [undefined, team.outsider, team.staff, team.kwaku]) {
      expect(await page(viewer)).toMatchObject({ isPrivate: false })
      expect(await image(viewer)).toEqual(
        await readFile("public/seed-files/system-boundary.png")
      )
    }

    await stopSharing(by(team.esi))
    expect(await refused(page())).toBe(NOT_THERE)
    expect(await refused(image())).toBe(NOT_THERE)
    expect(await page(team.esi)).toMatchObject({ isPrivate: true })
  })

  it("with a code or a picture that does not exist: nobody", async () => {
    await sharePortfolio(by(team.kwaku))

    for (const wrong of ["abcdefghjkmn", "", "x' OR 1=1", code.toUpperCase()]) {
      expect(await refused(page(team.kwaku, wrong))).toBe(NOT_THERE)
      expect(await refused(image(team.kwaku, wrong))).toBe(NOT_THERE)
    }

    for (const wrong of [team.diagram.image, "nothing", team.id]) {
      expect(await refused(image(undefined, code, wrong))).toBe(NOT_THERE)
    }
  })

  it("never sends a file that is not a PNG", async () => {
    await sharePortfolio(by(team.kwaku))
    await database
      .update(files)
      .set({ contentType: "text/html" })
      .where(eq(files.id, team.diagram.image))
    await expect(image()).rejects.toThrow()
  })
})

describe("the team on the page", () => {
  it("names only who agreed, the leader first, and says how many students there are", async () => {
    await sharePortfolio(by(team.kwaku))
    expect(await page()).toMatchObject({ students: 3, team: [] })
    expect(await page()).not.toHaveProperty("supervisor", expect.anything())

    await showMyName(by(team.esi))

    const names = async () => (await page()).team.map(({ name }) => name)
    const esi = (await world.emailOf(team.esi)).name
    const kwaku = (await world.emailOf(team.kwaku)).name

    expect((await page()).team).toEqual([{ name: esi, roles: ["Design Lead"] }])

    await showMyName(by(team.kwaku))
    expect(await names()).toEqual([kwaku, esi])

    await showMyName(by(team.lecturer))
    expect((await page()).supervisor).toBe(
      (await world.emailOf(team.lecturer)).name
    )

    await hideMyName(by(team.kwaku))
    await hideMyName(by(team.lecturer))
    expect(await names()).toEqual([esi])
    expect((await page()).supervisor).toBeUndefined()
  })

  it("lets a supervisor hide their name after a student got the same phone number", async () => {
    await sharePortfolio(by(team.kwaku))
    await showMyName(by(team.lecturer))

    const student = await world.addPerson("Adjoa", "adjoa@x.example", "student")

    const [lecturer] = await database
      .select({ phone: personProfiles.phone })
      .from(personProfiles)
      .where(eq(personProfiles.personId, team.lecturer))

    await database
      .update(personProfiles)
      .set({ phone: lecturer!.phone })
      .where(eq(personProfiles.personId, student))

    const theirs = () => readPortfolio(by(team.lecturer))

    // No longer confirmed, so nothing else of the team's is theirs.
    expect(await theirs()).toMatchObject({ isOnPage: false, mayHideName: true })
    expect(await refused(stopSharing(by(team.lecturer)))).toBe(
      notConfirmedYet().message
    )
    expect((await page()).supervisor).toBeDefined()

    await hideMyName(by(team.lecturer))
    expect((await page()).supervisor).toBeUndefined()
    expect(await theirs()).toMatchObject({ mayHideName: false })
    expect(await refused(showMyName(by(team.lecturer)))).toBe(
      notConfirmedYet().message
    )
  })

  it("is of 1 student when there is one", async () => {
    for (const personId of [team.esi, team.abena]) {
      await database
        .delete(personProjectRoles)
        .where(
          and(
            eq(personProjectRoles.projectId, team.id),
            eq(personProjectRoles.personId, personId)
          )
        )
    }

    expect(await page(team.kwaku)).toMatchObject({ students: 1, team: [] })
  })
})

describe("what the page says", () => {
  it("picks each value by name, for a visitor the same as for the team", async () => {
    await saveAbout({
      ctx: ctx(team.kwaku),
      input: { projectId: team.id, revision: 2, about: "<b>A guard</b>" },
    })
    await sharePortfolio(by(team.kwaku))

    const shown = await page()

    expect(Object.keys(shown).toSorted()).toEqual([
      "about",
      "finishedOn",
      "isPrivate",
      "kind",
      "phases",
      "pictures",
      "route",
      "students",
      "supervisor",
      "team",
      "title",
      "where",
    ])
    expect(shown).toMatchObject({
      title: "Peeler",
      route: "Product design",
      finishedOn: "2027-04-24",
      kind: "Final-Year Capstone",
      where: "Mechanical, KNUST",
      about: "<b>A guard</b>",
      pictures: [{ id: picture, caption: "The boundary" }],
    })
    expect(await page(team.kwaku)).toEqual(shown)
  })

  it("says where the team is from by its kind", async () => {
    const put = (values: Partial<typeof projectDetails.$inferInsert>) =>
      database
        .update(projectDetails)
        .set(values)
        .where(eq(projectDetails.projectId, team.id))

    await put({ teamKind: "independent", groupId: null, groupName: null })
    expect((await page(team.kwaku)).where).toBe("Independent team")
    await put({
      teamKind: "student_association",
      groupId: null,
      groupName: "Robotics Club",
    })
    expect((await page(team.kwaku)).where).toBe("Robotics Club")
    expect(await database.$count(supervisorGroups)).toBeGreaterThan(0)
  })
})

describe("the result of a phase", () => {
  it("is Approved with its day, Thesis only with its day, or Skipped, and nothing of why", async () => {
    await begin({ thesisOnly: "02D", skipped: ["02E", "02F"] })
    // Sent back once before it was approved, with what the supervisor wrote.
    await database.insert(phaseSubmissions).values({
      projectId: team.id,
      workbook: "02D",
      submittedBy: team.kwaku,
      submittedAt: new Date("2026-12-08T09:00:00Z"),
      checkResults: [],
      limitValues: {},
      decision: "sent_back",
      comment: SECRETS.comment,
      decidedBy: team.lecturer,
      decidedAt: new Date("2026-12-08T10:00:00Z"),
    })
    // The one on a screen, which the project had before it was finished.
    expect(
      await database.$count(
        recordComments,
        eq(recordComments.body, SECRETS.comment)
      )
    ).toBe(1)
    await sharePortfolio(by(team.kwaku))

    const { phases } = await page()

    expect(phases.map(({ result }) => result)).toEqual([
      "approved",
      "approved",
      "approved",
      "thesis_only",
      "skipped",
      "skipped",
      "approved",
    ])
    expect(phases[3]).toEqual({
      name: "P4 Simulation",
      result: "thesis_only",
      day: "2026-12-10",
    })
    expect(phases[4]).toEqual({
      name: "P5 Parts list and drawings",
      result: "skipped",
    })
    expect(phases[6]?.day).toBe("2027-04-24")

    const sent = JSON.stringify(await page())

    for (const secret of Object.values(SECRETS)) {
      expect(sent).not.toContain(secret)
    }

    expect(sent).not.toContain("SECRET")
    expect(sent).not.toContain("tests_failed")
  })
})
