import { and, eq, inArray } from "drizzle-orm"
import { afterAll, describe, expect, it, vi } from "vitest"

import {
  auditLog,
  notifications,
  portfolioNames,
  portfolioPictures,
  portfolios,
  projectDetails,
  projects,
  type NotificationKind,
} from "@/db/schema"
import { changeMessages } from "@/lib/phase-changes"
import { portfolioMessages } from "@/lib/portfolio"
import { portfolioPath } from "@/lib/project-paths"
import { refusals } from "@/lib/screen-refusals"
import { saveScreen } from "@/server/phases/save-screen"
import { refused } from "@/server/phases/testing"
import { closeProject } from "@/server/projects/close-project"
import { unlockCleanCopy } from "@/server/workspaces/clean-copy"

import { saveAbout, savePictures } from "./edit-portfolio"
import { offeredPictures } from "./offered-pictures"
import { isPortfolioCode, newPortfolioCode } from "./portfolio-code"
import { hideMyName, showMyName } from "./portfolio-names"
import { readPortfolio } from "./read-portfolio"
import { sharePortfolio, stopSharing, stopSharingIn } from "./share-portfolio"
import { createPortfolioWorld, type FinishedTeam } from "./testing"

vi.setConfig({ testTimeout: 60_000, hookTimeout: 60_000 })

const world = createPortfolioWorld()

const { database, ctx } = world

afterAll(async () => {
  await database.pool.end()
})

const LEADER_ONLY = "Only the Project Lead can do this."

const TEAM_ONLY = "Only the students and the supervisor can do this."

const NOT_THERE = "Page not found"

const DONE = "it was not refused"

const on = ({ id }: { id: string }) => ({ projectId: id })

const linesOf = (kind: NotificationKind) =>
  database
    .select({
      personId: notifications.personId,
      title: notifications.title,
      path: notifications.path,
    })
    .from(notifications)
    .where(eq(notifications.kind, kind))

const auditOf = (projectId: string) =>
  database
    .select()
    .from(auditLog)
    .where(
      and(
        eq(auditLog.projectId, projectId),
        inArray(auditLog.field, [
          "portfolio",
          "portfolio_text",
          "portfolio_pictures",
          "portfolio_name",
        ])
      )
    )

const shareAs = (team: FinishedTeam, actor = team.kwaku) =>
  sharePortfolio({ ctx: ctx(actor), input: on(team) })

const everyAction = (team: FinishedTeam, actor: string) => {
  const input = on(team)
  const by = { ctx: ctx(actor) }

  return {
    share: () => sharePortfolio({ ...by, input }),
    about: () =>
      saveAbout({ ...by, input: { ...input, revision: 1, about: "x" } }),
    pictures: () =>
      savePictures({ ...by, input: { ...input, revision: 1, pictures: [] } }),
    stop: () => stopSharing({ ...by, input }),
    show: () => showMyName({ ...by, input }),
    hide: () => hideMyName({ ...by, input }),
  }
}

describe("the code of a page", () => {
  it("is 12 of the small letters and digits without 0, 1, l and o, and never the same", () => {
    const codes = Array.from({ length: 2000 }, newPortfolioCode)

    expect(new Set(codes).size).toBe(codes.length)
    expect(codes.every((code) => /^[a-km-np-z2-9]{12}$/.test(code))).toBe(true)
    expect(new Set(codes.join("")).size).toBe(32)
    expect(codes.every(isPortfolioCode)).toBe(true)
    expect(isPortfolioCode("sampgrater2")).toBe(false)
    expect(isPortfolioCode("sampgrater20")).toBe(false)
  })
})

describe("the final approval", () => {
  it("makes one portfolio, private and empty, and asks the team and the supervisor about their names", async () => {
    const team = await world.finished()

    expect(await world.portfolioOf(team.id)).toMatchObject({
      about: null,
      revision: 1,
      sharedAt: null,
      sharedBy: null,
    })
    expect(
      await database.$count(portfolios, eq(portfolios.projectId, team.id))
    ).toBe(1)
    expect(await database.$count(portfolioNames)).toBe(0)
    expect(await database.$count(portfolioPictures)).toBe(0)

    const lines = await linesOf("portfolio_ready")

    expect(lines.map(({ personId }) => personId).toSorted()).toEqual(
      [team.kwaku, team.esi, team.abena, team.lecturer].toSorted()
    )
    expect(lines[0]).toMatchObject({
      title: "Choose whether your name is on the portfolio page of Peeler",
      path: portfolioPath(team.id),
    })
  })

  it("is undone when the portfolio cannot be saved", async () => {
    const team = await world.almostFinished()

    // One that is there already, which the database refuses a second of.
    await database
      .insert(portfolios)
      .values({ projectId: team.id, code: newPortfolioCode() })
    await expect(world.approveLast(team)).rejects.toThrow()
    expect(await world.statusOf(team.id)).toBe("active")
    expect(await linesOf("phase_approved")).not.toContainEqual(
      expect.objectContaining({ title: expect.stringContaining("P7") })
    )
  })

  it("has a code no other portfolio has", async () => {
    const team = await world.finished()
    const { code } = (await world.portfolioOf(team.id))!

    const [other] = await database
      .insert(projects)
      .values({ name: "Other", requestId: "IGA-X", serviceTrack: "AC-PD" })
      .returning()

    await expect(
      database.insert(portfolios).values({ projectId: other!.id, code })
    ).rejects.toThrow()
  })
})

describe("who may do what", () => {
  it("lets only the leader share and edit, a student and the supervisor stop and choose their name, and an observer and a mentor nothing", async () => {
    const team = await world.finished()

    for (const actor of [team.esi, team.lecturer]) {
      const { share, about, pictures, show, hide, stop } = everyAction(
        team,
        actor
      )

      for (const act of [share, about, pictures]) {
        expect(await refused(act())).toBe(LEADER_ONLY)
      }

      for (const act of [show, hide, stop]) {
        expect(await refused(act())).toBe(DONE)
      }
    }

    for (const actor of [team.observer, team.mentor]) {
      const { share, about, pictures, show, hide, stop } = everyAction(
        team,
        actor
      )

      for (const act of [share, about, pictures]) {
        expect(await refused(act())).toBe(LEADER_ONLY)
      }

      for (const act of [show, hide, stop]) {
        expect(await refused(act())).toBe(TEAM_ONLY)
      }
    }

    for (const act of Object.values(everyAction(team, team.outsider))) {
      expect(await refused(act())).toBe(NOT_THERE)
    }

    expect((await world.portfolioOf(team.id))?.revision).toBe(1)
    expect(await database.$count(portfolioNames)).toBe(0)
  })

  it("works on no project that is under way or was closed early", async () => {
    const team = await world.almostFinished()

    const assertNothingWorks = async () => {
      for (const act of Object.values(everyAction(team, team.kwaku))) {
        expect(await refused(act())).toBe(NOT_THERE)
      }

      expect(
        await refused(readPortfolio({ ctx: ctx(team.kwaku), input: on(team) }))
      ).toBe(NOT_THERE)
    }

    await assertNothingWorks()
    await closeProject({
      ctx: ctx(team.kwaku),
      input: { ...on(team), reason: "Stopped." },
    })
    await assertNothingWorks()
  })

  it("leaves everything else of a finished project refused", async () => {
    const team = await world.finished()

    expect(
      await refused(
        saveScreen({
          ctx: ctx(team.kwaku),
          input: { ...on(team), toolId: "02G-CH-01", values: {} },
        })
      )
    ).toBe(refusals.finalApproval)
  })

  it("shows an observer the page without a button, and the leader what may be picked", async () => {
    const team = await world.finished()

    const as = (actor: string) =>
      readPortfolio({ ctx: ctx(actor), input: on(team) })

    expect(await as(team.observer)).toMatchObject({
      isLeader: false,
      isOnPage: false,
      offered: [],
    })
    expect(await as(team.lecturer)).toMatchObject({
      isLeader: false,
      isOnPage: true,
    })

    const { offered, people, isLeader } = await as(team.kwaku)

    expect(isLeader).toBe(true)
    expect(offered.length).toBeGreaterThan(0)
    expect(people[0]?.id).toBe(team.kwaku)
    expect(people.at(-1)?.id).toBe(team.lecturer)
  })
})

describe("a name", () => {
  it("is always that of the person who asks, whatever else is sent", async () => {
    const team = await world.finished()

    const forSomeoneElse = {
      ...on(team),
      personId: team.kwaku,
      actor: team.kwaku,
    }

    await showMyName({ ctx: ctx(team.esi), input: forSomeoneElse })

    const shown = () =>
      database.select({ id: portfolioNames.personId }).from(portfolioNames)

    expect(await shown()).toEqual([{ id: team.esi }])

    await showMyName({ ctx: ctx(team.kwaku), input: on(team) })
    await hideMyName({ ctx: ctx(team.esi), input: forSomeoneElse })
    expect(await shown()).toEqual([{ id: team.kwaku }])
  })

  it("tells nobody, and is in the audit log once however often it is pressed", async () => {
    const team = await world.finished()
    const before = await database.$count(notifications)

    await showMyName({ ctx: ctx(team.esi), input: on(team) })
    await showMyName({ ctx: ctx(team.esi), input: on(team) })
    await hideMyName({ ctx: ctx(team.esi), input: on(team) })
    await hideMyName({ ctx: ctx(team.esi), input: on(team) })
    expect(await database.$count(notifications)).toBe(before)

    const lines = await auditOf(team.id)

    expect(lines.map(({ newValue }) => newValue).toSorted()).toEqual([
      "hidden",
      "shown",
    ])
  })
})

describe("sharing", () => {
  it("tells the others, and keeps the address when it stops and starts again", async () => {
    const team = await world.finished()
    const { code } = (await world.portfolioOf(team.id))!

    await shareAs(team)
    // Again changes nothing and tells nobody.
    const { sharedAt } = (await world.portfolioOf(team.id))!

    await shareAs(team)
    expect((await world.portfolioOf(team.id))?.sharedAt).toEqual(sharedAt)

    const shared = await linesOf("portfolio_shared")

    expect(shared.map(({ personId }) => personId).toSorted()).toEqual(
      [team.esi, team.abena, team.lecturer].toSorted()
    )
    expect(shared[0]).toMatchObject({
      title: "The portfolio page of Peeler is shared",
      path: portfolioPath(team.id),
    })

    await stopSharing({ ctx: ctx(team.esi), input: on(team) })
    await stopSharing({ ctx: ctx(team.kwaku), input: on(team) })

    const stopped = await linesOf("portfolio_private")

    expect(stopped.map(({ personId }) => personId).toSorted()).toEqual(
      [team.kwaku, team.abena, team.lecturer].toSorted()
    )
    expect(stopped[0]?.title).toBe(
      "The portfolio page of Peeler is private again"
    )
    expect(await world.portfolioOf(team.id)).toMatchObject({
      code,
      sharedAt: null,
      sharedBy: null,
    })

    await shareAs(team)
    expect((await world.portfolioOf(team.id))?.code).toBe(code)
    expect(await auditOf(team.id)).toHaveLength(3)
  })

  it("is refused while the closing fee is owed, and works once it is settled", async () => {
    const team = await world.finished()

    await world.setWorkspace(team.workspace, { plan: "academy_free" })
    await database.transaction(async (transaction) => {
      await transaction
        .update(projectDetails)
        .set({ cleanCopyUnlockedAt: null })
        .where(eq(projectDetails.projectId, team.id))
    })

    const share = () =>
      sharePortfolio({
        ctx: ctx(team.kwaku),
        input: on(team),
        checkClosingFee: true,
      })

    expect(await refused(share())).toBe(changeMessages.closingFeeOwed)
    expect((await world.portfolioOf(team.id))?.sharedAt).toBeNull()

    await database.transaction((transaction) =>
      unlockCleanCopy(transaction, team.id)
    )
    await share()
    expect((await world.portfolioOf(team.id))?.sharedAt).not.toBeNull()
  })

  it("stops inside a caller's transaction, and goes on when that is undone", async () => {
    const team = await world.finished()

    await shareAs(team)

    const project = { id: team.id, name: "Peeler" }

    await expect(
      database.transaction(async (transaction) => {
        await stopSharingIn(transaction, { actor: team.lecturer, project })

        throw new Error("The refund failed")
      })
    ).rejects.toThrow("The refund failed")
    expect((await world.portfolioOf(team.id))?.sharedAt).not.toBeNull()

    await database.transaction((transaction) =>
      stopSharingIn(transaction, { actor: team.lecturer, project })
    )
    expect((await world.portfolioOf(team.id))?.sharedAt).toBeNull()
  })
})

describe("the text and the pictures", () => {
  it("saves a text of at most 1,000 characters, and never writes it in the audit log", async () => {
    const team = await world.finished()

    const save = (about: string, revision = 1) =>
      saveAbout({
        ctx: ctx(team.kwaku),
        input: { ...on(team), revision, about },
      })

    expect(await refused(save("x".repeat(1001)))).toBe(
      portfolioMessages.aboutTooLong
    )
    await save("x".repeat(1000))
    expect(await refused(save("Another", 1))).toBe(
      portfolioMessages.changedMeanwhile
    )
    await save("A guard that stops the drum", 2)
    expect(await world.portfolioOf(team.id)).toMatchObject({
      about: "A guard that stops the drum",
      revision: 3,
    })
    expect(JSON.stringify(await auditOf(team.id))).not.toContain("guard")
    expect(await auditOf(team.id)).toHaveLength(2)
  })

  it("offers the drawings of the approved work and of the chapters that are not left out", async () => {
    const team = await world.finished()

    const offered = () =>
      offeredPictures(database, { id: team.id, serviceTrack: "AC-PD" })

    expect(await offered()).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          fileId: team.diagram.image,
          name: "P1.1 Design Brief: System boundary & context diagram",
        }),
        expect.objectContaining({
          fileId: team.cover.image,
          name: expect.stringMatching(/^CH-01 .*: Cover$/),
        }),
      ])
    )

    const photo = await world.draw(team.id, team.kwaku)

    await world.write(team.id, "02G-CH-01", {
      secondPicture: world.asDrawing(photo),
    })
    expect(await offered()).toContainEqual(
      expect.objectContaining({
        fileId: photo.image,
        name: expect.stringMatching(/^CH-01 .*: Prototype as built$/),
      })
    )

    const section = await world.draw(team.id, team.kwaku)

    await world.write(team.id, "02G-CH-05", {
      sections: [
        {
          heading: "Shaft",
          text: "It works.",
          picture: world.asDrawing(section),
          caption: "The shaft",
        },
      ],
    })
    expect(await offered()).toContainEqual(
      expect.objectContaining({
        fileId: section.image,
        name: expect.stringMatching(/^CH-05 .*: Shaft$/),
      })
    )
  })

  it("refuses a drawing's scene, a file of another project and a made-up picture, each at its row", async () => {
    const team = await world.finished()

    const other = await world.start(team.kwaku, team.workspace, {
      title: "Other",
    })

    const theirs = await world.draw(other, team.kwaku)

    for (const picture of [
      team.diagram.scene,
      theirs.image,
      "11111111-1111-4111-8111-111111111111",
      "not-an-id",
      `file:${team.diagram.image}`,
    ]) {
      const saving = savePictures({
        ctx: ctx(team.kwaku),
        input: {
          ...on(team),
          revision: 1,
          pictures: [
            { picture: team.diagram.image, caption: "Good" },
            { picture, caption: "Bad" },
          ],
        },
      })

      await expect(saving).rejects.toMatchObject({
        message: portfolioMessages.notOffered,
        cause: { issues: [{ path: ["pictures.1.picture"] }] },
      })
    }

    expect(await database.$count(portfolioPictures)).toBe(0)
  })

  it("says what is wrong with each row", async () => {
    const team = await world.finished()
    const good = { picture: team.diagram.image, caption: "Good" }

    const save = (pictures: { picture: string; caption: string }[]) =>
      refused(
        savePictures({
          ctx: ctx(team.kwaku),
          input: { ...on(team), revision: 1, pictures },
        })
      )

    expect(await save([{ picture: "", caption: "x" }])).toBe(
      portfolioMessages.noPicture
    )
    expect(await save([{ ...good, caption: " " }])).toBe(
      portfolioMessages.noCaption
    )
    expect(await save([{ ...good, caption: "x".repeat(201) }])).toBe(
      "Use at most 200 characters."
    )
    expect(await save([good, good])).toBe(portfolioMessages.samePicture)
    expect(
      await save(
        Array.from({ length: 7 }, (_, index) => ({
          picture: `p${index}`,
          caption: "x",
        }))
      )
    ).toBe(portfolioMessages.tooManyPictures)
  })

  it("keeps the order, and the address of a picture that stays", async () => {
    const team = await world.finished()
    const diagram = { picture: team.diagram.image, caption: "The boundary" }
    const cover = { picture: team.cover.image, caption: "The cover" }

    const save = (
      revision: number,
      pictures: { picture: string; caption: string }[]
    ) =>
      savePictures({
        ctx: ctx(team.kwaku),
        input: { ...on(team), revision, pictures },
      })

    const shown = async () =>
      (await readPortfolio({ ctx: ctx(team.esi), input: on(team) })).pictures

    await save(1, [diagram, cover])

    const [first, second] = await shown()

    expect([first?.caption, second?.caption]).toEqual([
      "The boundary",
      "The cover",
    ])

    await save(2, [cover, diagram])
    expect((await shown()).map(({ id }) => id)).toEqual([second?.id, first?.id])
    await save(3, [])
    expect(await shown()).toEqual([])
    expect(await refused(save(3, []))).toBe(portfolioMessages.changedMeanwhile)
  })
})
