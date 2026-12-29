import { addComment } from "@imhogen/engine/comments/comments"
import { eq } from "drizzle-orm"
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest"
import { z } from "zod"

import {
  notifications,
  personProfiles,
  personProjectRoles,
  phaseSubmissions,
  supervisorReplacements,
  supervisorRequests,
  toolRecords,
  type Role,
} from "@/db/schema"
import { phaseTreeOf } from "@/lib/phase-tree"
import { phasePath } from "@/lib/project-paths"
import { closeProject } from "@/server/projects/close-project"
import { listMyProjects } from "@/server/projects/list-projects"
import { openProject } from "@/server/projects/with-project"
import { askForReplacement } from "@/server/supervisors/ask-for-replacement"
import { uploadRefusal } from "@/server/files/upload-router"

import { phaseStatesOf } from "./phase-states"
import { countReviews, listReviews } from "./read-reviews"
import { isReachable } from "./read-phases"
import { thesisOnlyPassesOf, whyNotLinked } from "./read-road"
import { refused, type Team } from "./testing"
import { at, DONE } from "./testing-marks"
import {
  createResearchWorld,
  FEASIBLE,
  NO_EVIDENCE,
  NOT_FEASIBLE,
  REASON,
} from "./testing-research"

// Each test takes a project through several approvals, which is slow while other files
// run too.
vi.setConfig({ testTimeout: 30_000 })

const world = createResearchWorld()

const { database, ctx, page, states, thesisOnly } = world

let team: Team

beforeEach(async () => {
  team = await world.begin()
})

afterAll(async () => {
  await database.pool.end()
})

const NOT_ALLOWED = "This result does not allow a thesis-only pass."

const ONLY_THESIS = "The idea is not feasible, so only the thesis can open."

const SKIPPED = "This phase was skipped."

const NOT_OPEN = "This phase is not open."

const CHANGING = "P6 is open for a change. Put its approved version back first."

const WAITING = "P6 waits for your review. Send it back first."

const DECIDED = "This phase was already decided."

const UNCONFIRMED = "You are not confirmed as the supervisor yet."

const BLOCKED =
  "P5 ended with a thesis-only pass, so this project cannot feed a linked project."

const DISPROVED =
  "P6 disproved the idea, so this project cannot feed a linked project."

const project = async () => {
  const opened = await openProject({
    ctx: ctx(team.kwaku),
    input: { projectId: team.id },
  })

  return opened.project
}

const linked = async () => whyNotLinked(database, await project())

const titles = async (person: string) =>
  (await world.bellOf(person)).map(({ title }) => title)

async function addPersonAs(role: Role) {
  const personId = await world.addPerson(
    role,
    `${role}@x.example`.toLowerCase()
  )

  await database
    .insert(personProjectRoles)
    .values({ personId, projectId: team.id, role })

  return personId
}

// Everything the project holds that a decision may change.
const everything = async () => ({
  states: await states(),
  submissions: await world.submissions(team),
  records: await world.records(team),
  requests: await world.requests(team),
  marks: await world.marks(team),
  bell: await database.select().from(notifications),
  audit: await world.auditLines(team.id),
})

async function changesNothing(run: () => Promise<void>) {
  const before = await everything()
  const message = await refused(run())

  expect(await everything()).toEqual(before)

  return message
}

describe("the result of a phase in review, and what the supervisor may do", () => {
  it.each([
    [FEASIBLE, undefined, true, undefined],
    ["Conditionally Feasible", undefined, true, undefined],
    [NOT_FEASIBLE, "The idea is not feasible", false, { asksUsedUp: false }],
    [NO_EVIDENCE, "Not enough evidence", true, { asksUsedUp: true }],
  ])("%s", async (verdict, name, approve, openThesisOnly) => {
    await world.submitP5(verdict)

    const theirs = await page("04E", team.lecturer)

    expect(theirs.may).toEqual({
      fillIn: false,
      checkCompleteness: false,
      decide: true,
      approve,
      openThesisOnly,
    })
    expect(theirs.result).toEqual(
      name && {
        name,
        found: verdict,
        result: expect.any(String),
        screen: { toolId: "04E-P5.4", name: "Risk & Go-No-Go" },
        linkedRefusal: undefined,
      }
    )
    expect(
      (await listReviews({ ctx: ctx(team.lecturer) })).waiting
    ).toMatchObject([{ project: { id: team.id }, result: name }])

    // Everyone else on the project reads the same, with nothing to press.
    for (const actor of [team.esi, await addPersonAs("Observer")]) {
      const view = await page("04E", actor)

      expect(view.result).toEqual(theirs.result)
      expect(view.may).toMatchObject({ approve: false, decide: false })
      expect(view.may.openThesisOnly).toBeUndefined()
    }
  })

  it("Supported and Refuted, in P6", async () => {
    await world.submitP5(FEASIBLE)
    await world.approveAt(2)
    await world.submitP6("Supported", 3)
    expect((await page("04F", team.lecturer)).result).toBeUndefined()

    await world.sendBack(team, team.lecturer, "Again", at(4), "04F")
    await world.submitP6("Refuted", 5)

    const view = await page("04F", team.lecturer)

    expect(view.result).toMatchObject({
      name: "Tests disprove the idea",
      found: "Refuted: EXP-01",
      screen: { toolId: "04F-P6.4", name: "Analysis & NCR Report" },
    })
    expect(view.may).toMatchObject({
      approve: true,
      openThesisOnly: { asksUsedUp: false },
    })
  })

  it("shows as it is typed, before anyone submits", async () => {
    await world.say(NOT_FEASIBLE)
    expect((await page()).result?.name).toBe("The idea is not feasible")
    await world.say(FEASIBLE)
    expect((await page()).result).toBeUndefined()
  })
})

describe("the ordinary approval", () => {
  it("with too little evidence opens P6, keeps the result and blocks nothing", async () => {
    await world.submitP5(NO_EVIDENCE)
    await world.approveAt(2)

    expect(await states()).toEqual({ "04E": "approved", "04F": "open" })
    expect((await world.submissions(team))[0]).toMatchObject({
      decision: "approved",
      result: "not_enough_evidence",
      resultFound: { found: NO_EVIDENCE, screen: { toolId: "04E-P5.4" } },
      isThesisOnly: false,
      usedUp: null,
      thesisOnlyReason: null,
    })

    const view = await page()

    expect(view.state).toBe("approved")
    expect(view.result).toMatchObject({
      name: "Not enough evidence",
      decided: { isThesisOnly: false, usedUp: [], why: undefined },
      linkedRefusal: undefined,
    })
    expect(await linked()).toBeUndefined()
    expect(await titles(team.kwaku)).toEqual(["P5 is approved. P6 is open"])
  })

  it("of tests that disprove the idea opens P7, and blocks linked projects", async () => {
    await world.submitP5(FEASIBLE)
    await world.approveAt(2)
    await world.submitP6("Refuted", 3)
    await world.approveAt(4, "04F")

    expect(await states()).toEqual({
      "04E": "approved",
      "04F": "approved",
      "04G": "open",
    })
    expect(await linked()).toBe(DISPROVED)
    expect((await page("04F")).result?.linkedRefusal).toBe(DISPROVED)
  })

  it("is refused for an idea that is not feasible", async () => {
    await world.submitP5(NOT_FEASIBLE)
    expect(await changesNothing(() => world.approveAt(2))).toBe(ONLY_THESIS)
  })
})

describe("opening only the thesis", () => {
  it("approves P5, opens P8, skips the rest and keeps why", async () => {
    await world.submitP5(NO_EVIDENCE)
    await world.quiet()
    await thesisOnly(2, {
      usedUp: ["budget", "time", "budget"],
      reason: `  ${REASON} `,
    })

    expect(await states()).toEqual({ "04E": "approved", "04H": "open" })
    expect(await world.statesOf(team)).toEqual(
      ["04E-P5.1", "04E-P5.2", "04E-P5.3", "04E-P5.4"].map((id) => [
        id,
        "locked",
      ])
    )

    const view = await page()

    expect(view.state).toBe("approved_thesis_only")
    expect(view.result).toMatchObject({
      name: "Not enough evidence",
      found: NO_EVIDENCE,
      decided: {
        isThesisOnly: true,
        usedUp: ["time", "budget"],
        why: REASON,
        at: at(2),
        by: "Dr. K. Mensah-Bonsu",
      },
      linkedRefusal: BLOCKED,
    })
    expect(view.signOffs.at(-1)).toMatchObject({
      decision: "Approved",
      date: at(2),
    })
    expect(view.reviews).toMatchObject([
      { decision: "approved", isThesisOnly: true, comment: REASON },
    ])
    expect(await linked()).toBe(BLOCKED)

    for (const workbook of ["04F", "04G"] as const) {
      const skipped = await page(workbook)

      expect(skipped).toMatchObject({
        state: "skipped",
        isOpened: false,
        skippedBy: {
          phase: { number: 5 },
          result: "Not enough evidence",
          why: REASON,
          at: at(2),
          by: "Dr. K. Mensah-Bonsu",
        },
        reviews: [],
      })
      expect(skipped.result).toBeUndefined()
    }

    expect((await page("04H")).state).toBe("open")
    expect((await page("04H")).held).toEqual([])

    expect(await thesisOnlyPassesOf(database, await project())).toEqual({
      passes: [
        {
          phase: expect.objectContaining({ number: 5 }),
          result: "not_enough_evidence",
          usedUp: ["time", "budget"],
          failedTests: [],
          reason: REASON,
          by: "Dr. K. Mensah-Bonsu",
          at: at(2),
        },
      ],
      skipped: [
        expect.objectContaining({ number: 6 }),
        expect.objectContaining({ number: 7 }),
      ],
    })

    const { decided, waiting } = await listReviews({
      ctx: ctx(team.lecturer),
    })

    expect(waiting).toEqual([])
    expect(decided).toMatchObject([
      { decision: "thesis_only", phase: { number: 5 } },
    ])
  })

  it("asks nothing about what ran out for the other results, and drops what is sent", async () => {
    await world.submitP5(NOT_FEASIBLE)
    await thesisOnly(2, { usedUp: ["time"] })
    expect((await world.submissions(team))[0]).toMatchObject({
      result: "not_feasible",
      isThesisOnly: true,
      usedUp: null,
      thesisOnlyReason: REASON,
    })
  })

  it("after P6 skips only P7", async () => {
    await world.submitP5(FEASIBLE)
    await world.approveAt(2)
    await world.submitP6("Refuted", 3)
    await thesisOnly(4, { workbook: "04F", usedUp: [] })

    expect(await states()).toEqual({
      "04E": "approved",
      "04F": "approved",
      "04H": "open",
    })
    expect((await page("04G")).skippedBy).toMatchObject({
      phase: { number: 6 },
      result: "Tests disprove the idea",
    })
  })

  it("needs what ran out and a reason of at most 500 characters", async () => {
    await world.submitP5(NO_EVIDENCE)

    const send = (fields: Parameters<typeof thesisOnly>[1]) =>
      changesNothing(() => thesisOnly(2, fields))

    expect(await send({ usedUp: [], reason: " " })).toBe(
      "Say what has run out."
    )
    expect(await send({ reason: " " })).toBe("Say why, so the team knows.")
    expect(await send({ reason: "x".repeat(501) })).toContain(
      "Use at most 500 characters."
    )
    expect(await refused(thesisOnly(2, { reason: "x".repeat(500) }))).toBe(DONE)
  })

  it("is refused without a bad result", async () => {
    await world.submitP5(FEASIBLE)
    expect(await changesNothing(() => thesisOnly())).toBe(NOT_ALLOWED)
  })

  it("is refused while a screen is not complete, in the words of today", async () => {
    await world.submitP5(NO_EVIDENCE)

    const record = (await world.records(team)).find(
      ({ toolId }) => toolId === "04E-P5.4"
    )

    await database
      .update(toolRecords)
      .set({ payload: { ...record!.payload, basis: "" } })
      .where(eq(toolRecords.id, record!.id))

    expect(await changesNothing(() => thesisOnly())).toBe(
      "This phase cannot be approved: P5.4 Risk & Go-No-Go is not complete."
    )
  })

  it("tells every student in the bell with the reason, and the leader by email", async () => {
    await world.submitP5(NOT_FEASIBLE)
    await world.quiet()
    await thesisOnly()

    const title = "P5 is approved for the thesis only. P8 is open"

    for (const student of [team.kwaku, team.esi, team.abena]) {
      expect(await world.bellOf(student)).toEqual([
        {
          kind: "phase_approved",
          title,
          text: REASON,
          path: phasePath(team.id, "04E"),
        },
      ])
    }

    expect(await world.bellOf(team.lecturer)).toEqual([])
    expect(world.sent()).toEqual([
      [
        "student.lead@university.example",
        "P5 of Dryer is approved for the thesis only",
      ],
    ])

    const { text } = world.transport().sent[0]!

    expect(text).toContain(`Reason: ${REASON}`)
    expect(text).toContain("P8 is open.")
  })

  it("stays saved when the email fails", async () => {
    await world.submitP5(NOT_FEASIBLE)
    world.transport().send = () => Promise.reject(new Error("no connection"))
    expect(await refused(thesisOnly())).toBe(DONE)
    expect(await states()).toEqual({ "04E": "approved", "04H": "open" })
  })

  it("ends a request of the team that says the supervisor does not answer", async () => {
    await world.submitP5(NOT_FEASIBLE, 1)

    const late = 60 * 24 * 14

    await askForReplacement({
      ctx: ctx(team.kwaku),
      input: {
        projectId: team.id,
        reason: "no_answer",
        details: "Nothing for two weeks.",
        name: "",
        email: "",
      },
      now: at(late),
    })
    await thesisOnly(late + 1)
    expect(await database.select().from(supervisorReplacements)).toMatchObject([
      { status: "ended", ending: "supervisor_answered" },
    ])
  })
})

describe("who may open only the thesis", () => {
  it("no student, observer or mentor, who all read the decision", async () => {
    await world.submitP5(NOT_FEASIBLE)

    const readers = [
      team.kwaku,
      await addPersonAs("Observer"),
      await addPersonAs("Mentor"),
    ]

    for (const actor of readers) {
      expect(await changesNothing(() => thesisOnly(2, { actor }))).toBe(
        UNCONFIRMED
      )
    }

    await thesisOnly()

    for (const actor of readers) {
      expect((await page("04E", actor)).result?.decided?.why).toBe(REASON)
    }
  })

  it("nobody who is not on the project, IMHOGEN's staff included", async () => {
    await world.submitP5(NOT_FEASIBLE)

    for (const actor of [team.yaw, team.ama]) {
      expect(await changesNothing(() => thesisOnly(2, { actor }))).toBe(
        "Page not found"
      )
      expect(await refused(page("04E", actor))).toBe("Page not found")
    }
  })

  it.each<[string, () => Promise<void>]>([
    [
      "is not confirmed",
      async () => {
        await database
          .update(supervisorRequests)
          .set({ status: "refused", reason: "Not a lecturer" })
          .where(eq(supervisorRequests.projectId, team.id))
      },
    ],
    [
      "became a student",
      async () => {
        await database
          .update(personProfiles)
          .set({ persona: "student" })
          .where(eq(personProfiles.personId, team.lecturer))
      },
    ],
    [
      "is a student on the team too",
      async () => {
        await database.insert(personProjectRoles).values({
          personId: team.lecturer,
          projectId: team.id,
          role: "CA",
        })
      },
    ],
  ])("no supervisor who %s, who still reads the result", async (_, change) => {
    await world.submitP5(NOT_FEASIBLE)
    await change()

    expect(await changesNothing(() => thesisOnly())).toBe(UNCONFIRMED)

    const view = await page("04E", team.lecturer)

    expect(view.result?.name).toBe("The idea is not feasible")
    expect(view.may.openThesisOnly).toBeUndefined()
  })

  it("nobody on a closed project", async () => {
    await world.submitP5(NOT_FEASIBLE)
    await closeProject({
      ctx: ctx(team.kwaku),
      input: { projectId: team.id, reason: "Enough" },
    })
    expect(await refused(thesisOnly())).toBe("This project is closed.")
  })
})

describe("two decisions", () => {
  it("at once save the first, and tell the second", async () => {
    await world.submitP5(NO_EVIDENCE)

    expect(
      await world.inOrder(team, [() => thesisOnly(2), () => world.approveAt(3)])
    ).toEqual([DONE, DECIDED])
    expect(await states()).toEqual({ "04E": "approved", "04H": "open" })
    expect(await refused(thesisOnly(4))).toBe(DECIDED)
  })

  it("the other way round open P6 and not the thesis", async () => {
    await world.submitP5(NO_EVIDENCE)
    expect(
      await world.inOrder(team, [() => world.approveAt(2), () => thesisOnly(3)])
    ).toEqual([DONE, DECIDED])
    expect(await states()).toEqual({ "04E": "approved", "04F": "open" })
  })

  it("never decide another submission than the page showed", async () => {
    await world.submitP5(NO_EVIDENCE)

    const [first] = await world.submissions(team)

    await world.sendBack(team, team.lecturer, "Again", at(2), "04E")
    await world.hand("04E", 3)
    expect(
      await changesNothing(() => thesisOnly(4, { submissionId: first!.id }))
    ).toBe(DECIDED)
  })
})

// P5 approved the ordinary way and in review again for a change, with P6 open.
async function secondLook(verdict = NOT_FEASIBLE) {
  await world.submitP5(FEASIBLE)
  await world.approveAt(2)
  await world.test("Supported")
  await world.reopenAt(10)
  await world.say(verdict)
  await world.hand("04E", 12)
}

describe("a phase in between that is open", () => {
  it("is skipped, its drafts are read and not changed, and it opens again with them", async () => {
    await secondLook()

    const draft = (await world.records(team)).find(
      ({ toolId }) => toolId === "04F-P6.4"
    )!

    await addComment({
      ctx: ctx(team.esi),
      input: { recordId: draft.id, body: "Look at run 3" },
    })
    await thesisOnly(13)

    expect(await states()).toEqual({
      "04E": "approved",
      "04F": "skipped",
      "04H": "open",
    })
    expect(await world.auditLines(team.id)).toContainEqual({
      action: "transitioned",
      field: "phase.04F",
      oldValue: "open",
      newValue: "skipped",
      reason: REASON,
    })

    const skipped = await page("04F")

    expect(skipped).toMatchObject({
      state: "skipped",
      isOpened: true,
      screens: [
        { toolId: "04F-P6.1", state: "draft" },
        { toolId: "04F-P6.2", state: "draft" },
        { toolId: "04F-P6.3", state: "draft" },
        { toolId: "04F-P6.4", state: "draft" },
      ],
      may: { fillIn: false },
      mayChange: { ask: false },
    })
    expect(await isReachable(database, draft.id)).toBe(true)

    // Nothing at all can be done there.
    expect(await refused(world.test("Refuted"))).toBe(SKIPPED)
    expect(
      await uploadRefusal(database, team.kwaku, {
        projectId: team.id,
        toolId: "04F-P6.4",
      })
    ).toBe(SKIPPED)
    expect(
      await refused(
        addComment({
          ctx: ctx(team.esi),
          input: { recordId: draft.id, body: "And run 4" },
        })
      )
    ).toBe(SKIPPED)
    expect(
      await refused(world.sign(team, team.esi, "DE", { workbook: "04F" }))
    ).toBe(SKIPPED)
    expect(await refused(world.submit(team, team.kwaku, at(14), "04F"))).toBe(
      SKIPPED
    )
    expect(
      await refused(world.ask(team, team.kwaku, { workbook: "04F" }))
    ).toBe(SKIPPED)
    // Nor in one that never opened.
    expect(await refused(world.submit(team, team.kwaku, at(14), "04G"))).toBe(
      SKIPPED
    )

    await world.quiet()
    await world.changeP5(FEASIBLE, 20)

    expect(await states()).toEqual({
      "04E": "approved",
      "04F": "open",
      "04H": "open",
    })
    expect(
      (await world.records(team)).find(({ toolId }) => toolId === "04F-P6.4")
    ).toEqual(draft)
    expect(await linked()).toBeUndefined()
    expect((await page("04G")).state).toBe("not_open")

    const again =
      "P5 is approved again. P6 is open. This project can feed a linked project again"

    for (const student of [team.kwaku, team.esi, team.abena]) {
      expect(await titles(student)).toContain(again)
    }

    const mail = world.transport().sent.at(-1)!

    expect(mail.subject).toBe("P5 of Dryer is approved again")
    expect(mail.text).toContain("This project can feed a linked project again.")

    // The thesis waits for both, though it can be written.
    const held = ["P6 is not approved yet.", "P7 is not approved yet."]

    expect((await page("04H")).held).toEqual(held)
    expect(await refused(world.submit(team, team.kwaku, at(30), "04H"))).toBe(
      held.join(" ")
    )

    await world.submitP6("Supported", 31)
    await world.approveAt(32, "04F")
    expect((await states())["04G"]).toBe("open")
    expect((await page("04H")).held).toEqual([held[1]])
    await world.submitP7(33)
    await world.approveAt(34, "04G")
    expect((await page("04H")).held).toEqual([])
    // It opened no second time.
    expect(await titles(team.kwaku)).toContain("P7 is approved")
  })

  it("is skipped when it was sent back too", async () => {
    await world.submitP5(FEASIBLE)
    await world.approveAt(2)
    await world.submitP6("Supported", 3)
    await world.sendBack(team, team.lecturer, "Run 3 is missing.", at(4), "04F")
    await world.reopenAt(10)
    await world.say(NOT_FEASIBLE)
    await world.hand("04E", 12)
    await thesisOnly(13)

    expect(await page("04F")).toMatchObject({
      state: "skipped",
      reviews: [{ comment: "Run 3 is missing." }],
    })
    await world.changeP5(FEASIBLE, 20)
    expect((await page("04F")).state).toBe("sent_back")
  })

  it("stops the decision while it is in review, and nothing changes", async () => {
    await world.submitP5(FEASIBLE)
    await world.approveAt(2)
    await world.reopenAt(10)
    await world.say(NOT_FEASIBLE)
    await world.hand("04E", 12)
    await world.putInReview("04F", 12)

    expect(await changesNothing(() => thesisOnly(13))).toBe(WAITING)
  })
})

describe("a phase in between with a change that is open", () => {
  // P6 approved and open for a change, and P5 in review again, not feasible.
  async function bothChanged() {
    await world.submitP5(FEASIBLE)
    await world.approveAt(2)
    await world.submitP6("Supported", 3)
    await world.approveAt(4, "04F")
    await world.reopenAt(5, "04F")
  }

  async function judgeP5() {
    await world.reopenAt(10)
    await world.say(NOT_FEASIBLE)
    await world.hand("04E", 12)
  }

  const putP6Back = async (minutes: number) => {
    const change = (await world.requests(team)).find(
      ({ workbook, status }) => workbook === "04F" && status === "approved"
    )!

    const { putVersionBack } = await import("./put-back")

    return putVersionBack({
      ctx: ctx(team.lecturer),
      input: {
        projectId: team.id,
        requestId: change.id,
        reason: "The first runs count.",
      },
      now: at(minutes),
    })
  }

  it("stops it while it is open", async () => {
    await bothChanged()
    await judgeP5()
    expect(await changesNothing(() => thesisOnly(13))).toBe(CHANGING)
  })

  it("stops it while it is in review for the change, and while it says Sent back", async () => {
    await bothChanged()
    await world.hand("04F", 8)
    await judgeP5()
    expect(await changesNothing(() => thesisOnly(13))).toBe(CHANGING)

    await world.sendBack(team, team.lecturer, "Again", at(14), "04F")
    expect((await page("04F")).state).toBe("sent_back")
    expect(await changesNothing(() => thesisOnly(15))).toBe(CHANGING)

    await putP6Back(16)
    expect(await refused(thesisOnly(17))).toBe(DONE)
    // P7 had opened when P6 was approved first.
    expect(await states()).toEqual({
      "04E": "approved",
      "04F": "approved",
      "04G": "skipped",
      "04H": "open",
    })
    expect((await page("04F")).state).toBe("approved")
  })

  it("opens what follows it when it is put back after P5 went the ordinary way", async () => {
    await world.submitP5(FEASIBLE)
    await world.approveAt(2)
    await world.submitP6("Supported", 3)
    await world.approveAt(4, "04F")
    await judgeP5()
    await thesisOnly(13)
    await world.reopenAt(14, "04F")
    await world.changeP5(FEASIBLE, 20)

    // P6 is on the road again and open, so P7 waits for it, and is no longer skipped.
    expect((await states())["04G"]).toBe("skipped")
    // As in the menu, what it held can be read, and nothing can be done there.
    expect(await page("04G")).toMatchObject({
      state: "not_open",
      isOpened: true,
      may: { fillIn: false },
    })
    expect(await refused(world.submit(team, team.kwaku, at(24), "04G"))).toBe(
      NOT_OPEN
    )

    await world.quiet()
    await putP6Back(30)
    expect((await states())["04G"]).toBe("open")
    expect(await titles(team.kwaku)).toEqual([
      "P6 is back to version 1. P7 is open",
    ])
  })
})

describe("the decision, changed later", () => {
  it("blocks linked projects until the phase is approved again", async () => {
    await world.submitP5(NOT_FEASIBLE)
    await thesisOnly()
    await world.reopenAt(10)

    expect((await page()).state).toBe("open_for_change")
    expect(await linked()).toBe(BLOCKED)
    expect((await page()).result?.linkedRefusal).toBe(BLOCKED)
    expect((await page("04F")).state).toBe("skipped")

    await world.say(NO_EVIDENCE)
    await world.hand("04E", 12)
    await world.quiet()
    await thesisOnly(13)

    // The same way again: nothing opens, and it is the second version.
    expect(await states()).toEqual({ "04E": "approved", "04H": "open" })
    expect(await titles(team.kwaku)).toEqual([
      "P5 is approved for the thesis only",
    ])
    expect(world.transport().sent[0]!.text).not.toContain("is open")
    expect(await world.requests(team)).toMatchObject([
      { status: "applied", appliedVersion: 2 },
    ])
    expect((await page()).earlier).toMatchObject([
      { number: 1, isThesisOnly: true },
    ])
    expect(await linked()).toBe(BLOCKED)
  })

  it("does not say the block is over while another phase keeps it", async () => {
    await world.submitP5(FEASIBLE)
    await world.approveAt(2)
    await world.submitP6("Refuted", 3)
    await world.approveAt(4, "04F")
    await world.reopenAt(10)
    await world.say(NOT_FEASIBLE)
    await world.hand("04E", 12)
    await thesisOnly(13)
    await world.quiet()
    await world.changeP5(FEASIBLE, 20)

    expect(await linked()).toBe(DISPROVED)
    // P7 had opened, and was skipped.
    expect(await titles(team.kwaku)).toContain(
      "P5 is approved again. P7 is open"
    )
  })

  it("keeps the block and the skipped phases when the version is put back", async () => {
    await secondLook()
    await thesisOnly(13)
    await world.reopenAt(20)
    await world.say(FEASIBLE)
    await world.putBack(team, team.lecturer, { now: at(22) })

    expect((await page()).state).toBe("approved_thesis_only")
    expect((await page()).approvedVersion).toBe(2)
    expect((await page()).result?.decided?.why).toBe(REASON)
    expect(await linked()).toBe(BLOCKED)
    expect(await states()).toEqual({
      "04E": "approved",
      "04F": "skipped",
      "04H": "open",
    })
  })

  it("is final once the thesis is approved", async () => {
    await world.submitP5(NOT_FEASIBLE)
    await thesisOnly()
    await world.putInReview("04H", 3)
    await world.approveAt(4, "04H")
    expect(
      await refused(
        world.ask(team, team.kwaku, { workbook: "04E", screens: ["04E-P5.4"] })
      )
    ).toBe("This project has its final approval, so it cannot change.")
  })
})

describe("where else it shows", () => {
  it("on the tile, in the states and in the menu", async () => {
    await secondLook()
    await thesisOnly(13)

    const shown = await phaseStatesOf(database, [team.id])

    expect(
      Object.fromEntries(shown.map(({ workbook, state }) => [workbook, state]))
    ).toMatchObject({
      "04D": "approved",
      "04E": "approved_thesis_only",
      "04F": "skipped",
      "04H": "open",
    })

    const tile = async () =>
      (await listMyProjects({ ctx: ctx(team.kwaku), input: {} })).find(
        ({ id }) => id === team.id
      )?.phase

    expect(await tile()).toEqual({ number: 8, state: "open" })

    const { newest, workbooks } = await phaseTreeOf(ctx(team.kwaku), {
      project: await project(),
    })

    const folder = (id: string) => workbooks.find((each) => each.id === id)

    expect(newest).toBe("04H")
    // P6 had opened, so its screens are links. P7 had not.
    expect(folder("04F")?.tools[0]).toMatchObject({ open: true })
    expect(folder("04G")?.shut).toBe("Skipped")
    // The ring of each says the same as its page does.
    expect(
      ["04E", "04F", "04G", "04H"].map((id) => folder(id)?.stateName)
    ).toEqual(["Approved, thesis only", "Skipped", "Skipped", "Open"])
    expect(folder("04H")?.shut).toBeUndefined()
    expect(await countReviews({ ctx: ctx(team.lecturer) })).toEqual({
      supervises: true,
      waiting: 0,
    })
  })

  it("a shut phase that is not skipped says nothing of it in the menu", async () => {
    const { workbooks } = await phaseTreeOf(ctx(team.kwaku), {
      project: await project(),
    })

    expect(workbooks.every(({ shut }) => shut === undefined)).toBe(true)
  })
})

describe("the database refuses", () => {
  const pass = {
    decision: "approved",
    decidedAt: at(2),
    result: "not_feasible",
    resultFound: {
      found: NOT_FEASIBLE,
      screen: { toolId: "04E-P5.4", name: "Risk & Go-No-Go" },
    },
    isThesisOnly: true,
    thesisOnlyReason: REASON,
  } as const

  const save = (values: Partial<typeof phaseSubmissions.$inferInsert>) =>
    database
      .update(phaseSubmissions)
      .set({ ...pass, decidedBy: team.lecturer, ...values })
      .where(eq(phaseSubmissions.projectId, team.id))
      .then(
        () => DONE,
        (error: Error) =>
          z.object({ constraint: z.string() }).parse(error.cause).constraint
      )

  const THESIS_ONLY = "phase_submissions_thesis_only"

  it("a thesis-only pass that is not approved, or has no result or reason", async () => {
    await world.submitP5(NOT_FEASIBLE)

    expect(
      await save({
        decision: null,
        decidedAt: null,
        decidedBy: null,
        result: null,
        resultFound: null,
      })
    ).toBe(THESIS_ONLY)
    expect(await save({ result: null, resultFound: null })).toBe(THESIS_ONLY)
    expect(await save({ thesisOnlyReason: null })).toBe(THESIS_ONLY)
    expect(await save({ thesisOnlyReason: "" })).toBe(THESIS_ONLY)
    expect(await save({ usedUp: [] })).toBe(THESIS_ONLY)
    expect(await save({ isThesisOnly: false })).toBe(THESIS_ONLY)
    expect(await save({ resultFound: null })).toBe("phase_submissions_result")
    expect(await save({})).toBe(DONE)
  })
})
