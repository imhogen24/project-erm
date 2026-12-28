import { refusal } from "@imhogen/engine/records/record-result"
import {
  unsafeApproveGroupIn,
  unsafeReopenGroupIn,
  unsafeSendBackGroupIn,
  unsafeSubmitGroupIn,
} from "@imhogen/engine/records/record-group"
import { createRecord } from "@imhogen/engine/records/create-record"
import * as registry from "@imhogen/engine/tools/registry"
import { and, eq } from "drizzle-orm"
import {
  afterAll,
  beforeEach,
  describe,
  expect,
  it,
  onTestFinished,
  vi,
} from "vitest"

import {
  personProjectRoles,
  phaseReleases,
  projectPhases,
  supervisorRequests,
  toolRecords,
  type Role,
} from "@/db/schema"
import { gateOf } from "@/lib/gates"
import { startingLimits } from "@/lib/project-limits"
import { phasePath } from "@/lib/project-paths"
import { leaveProject } from "@/server/projects/change-people"
import { closeProject } from "@/server/projects/close-project"
import { sampleLifePhases } from "@/samples/brief"
import { NOW } from "@/server/projects/testing"
import {
  BELIEVE_AND_PUGH,
  CONCEPT_SYNTHESIS,
  CYCLE_PLAN,
  DESIGN_BRIEF,
  ENV_REG_REQS,
  FUNCTION_STRUCTURE,
  LIFE_PHASE_ANALYSIS,
  LIFE_PHASE_REQS,
  MASTER_SPEC,
  MORPH_MATRIX,
  ORGANS,
  PLAN_AND_STRATEGY,
  SYSTEM_REQS,
  TRANSFORMATION,
} from "@/lib/tool-id"

import {
  createReviewWorld,
  refused,
  BRIEF,
  withCell,
  type Team,
} from "./testing"

// Each test fills in a whole phase, which is slow while other files run too.
vi.setConfig({ testTimeout: 20_000 })

const world = createReviewWorld()

const { database, ctx } = world

let team: Team

beforeEach(async () => {
  team = await world.setUp()
})

afterAll(async () => {
  await database.pool.end()
})

const inEveryScreen = (state: string) =>
  [
    DESIGN_BRIEF,
    LIFE_PHASE_ANALYSIS,
    LIFE_PHASE_REQS,
    SYSTEM_REQS,
    ENV_REG_REQS,
    MASTER_SPEC,
    PLAN_AND_STRATEGY,
    CYCLE_PLAN,
  ].map((toolId) => [toolId, state])

const CANNOT = "This phase cannot be submitted yet."

const submit = (actor = team.kwaku) => world.submit(team, actor)

async function addReader(role: Role) {
  const personId = await world.addPerson(
    role,
    `${role}@x.example`.toLowerCase()
  )

  await database
    .insert(personProjectRoles)
    .values({ personId, projectId: team.id, role })

  return personId
}

const dropRole = (role: Role) =>
  database
    .delete(personProjectRoles)
    .where(
      and(
        eq(personProjectRoles.projectId, team.id),
        eq(personProjectRoles.role, role)
      )
    )

const unconfirm = () =>
  database
    .update(supervisorRequests)
    .set({ status: "refused", reason: "Not a lecturer" })
    .where(eq(supervisorRequests.projectId, team.id))

const rowOf = async (role: string, actor = team.kwaku) =>
  (await world.view(team, actor)).signOffs.find(({ key }) => key === role)!

const nothingMoved = async () => {
  expect(await world.phaseState(team)).toBe("open")
  expect(await world.submissions(team)).toEqual([])
  expect((await world.records(team)).map(({ state }) => state)).not.toContain(
    "submitted"
  )
}

describe("the phase page", () => {
  it("says what is missing: not started, a number of answers, or nothing", async () => {
    await world.save(team, team.kwaku, DESIGN_BRIEF, {
      problemStatement: "By hand",
    })

    const { screens, state, targetDate, isComplete, checks } = await world.view(
      team,
      team.kwaku
    )

    expect(state).toBe("open")
    expect(targetDate).toBe("2027-01-15")
    expect(screens).toMatchObject([
      // Six texts, seven statuses and the two tables.
      { toolId: DESIGN_BRIEF, state: "draft", wrong: 15 },
      { toolId: LIFE_PHASE_ANALYSIS, state: "notStarted", wrong: 0 },
      ...[
        LIFE_PHASE_REQS,
        SYSTEM_REQS,
        ENV_REG_REQS,
        MASTER_SPEC,
        PLAN_AND_STRATEGY,
        CYCLE_PLAN,
      ].map((toolId) => ({ toolId, state: "notStarted", wrong: 0 })),
    ])
    expect(isComplete).toBe(false)
    expect(checks.map(({ id, problem }) => [id, problem])).toEqual([
      [
        "G-1.1",
        "Not verified yet: Problem Statement, Background Context, Current Solutions, Gap Identified, Primary Objective and 12 more.",
      ],
      [
        "G-1.2",
        "Not mapped yet: 1. Planning & Design, 2. Material Sourcing, 3. Mfg / Fabrication, 4. Assembly, 5. Transportation and 5 more.",
      ],
      ["G-1.3", "No specifications are filled in yet."],
      ["G-1.4", "No conflicts are filled in yet."],
      [
        "G-1.5",
        "Not done yet: P2.1 TrfP & TS Analysis, P2.2 Strategy Selection, P2.3 Difficulty Assessment, P2.4 Task Allocation, P2.5 Time-Based Planning and 7 more.",
      ],
      [
        "G-1.6",
        "No requirement for: 2. Material Sourcing, 3. Mfg / Fabrication, 4. Assembly, 5. Transportation, 6. Installation and 4 more.",
      ],
    ])
  })

  it("is read by everyone on the project, and is not there for anyone else", async () => {
    await world.complete(team)

    for (const role of ["Observer", "Mentor"] as const) {
      const { may, signOffs } = await world.view(team, await addReader(role))

      expect(may).toEqual({
        fillIn: false,
        checkCompleteness: false,
        decide: false,
        approve: false,
      })
      expect(signOffs.some(({ signAs }) => signAs)).toBe(false)
    }

    expect((await world.view(team, team.lecturer)).may).toEqual({
      fillIn: false,
      checkCompleteness: false,
      decide: false,
      approve: false,
    })

    for (const actor of [team.ama, team.yaw]) {
      expect(await refused(world.view(team, actor))).toBe("Page not found")
    }

    for (const workbook of ["01", "03A", "09Z"]) {
      expect(await refused(world.view(team, team.kwaku, workbook))).toBe(
        "Page not found"
      )
    }
  })

  it("of a phase that is not open says nothing of a draft left there", async () => {
    const view = await world.view(team, team.kwaku, "02B")

    expect(view).toMatchObject({
      state: "not_open",
      screens: [
        TRANSFORMATION,
        FUNCTION_STRUCTURE,
        MORPH_MATRIX,
        CONCEPT_SYNTHESIS,
        BELIEVE_AND_PUGH,
        ORGANS,
      ].map((toolId) => ({ toolId, state: "notStarted" })),
      releases: gateOf("02B").releases.map(({ id }) => ({
        id,
        isChecked: false,
      })),
    })
    expect(view.signOffs.map(({ decision }) => decision)).toEqual([
      "Pending",
      "Pending",
      "Pending",
      "Pending",
    ])
  })

  it("names what each role signs for", async () => {
    expect(
      (await world.view(team, team.kwaku)).signOffs.map((row) => [
        row.role,
        row.names,
        row.signsFor,
      ])
    ).toEqual([
      ["PL Project Lead", ["Kwaku Boateng"], "Completeness and cycle plan"],
      [
        "DE Design Lead",
        ["Esi Mansah"],
        "Life phases, requirements and specification",
      ],
      [
        "AN Analysis & Simulation Engineer",
        ["Abena Darkoa"],
        "Environmental and regulatory limits",
      ],
      ["SUP Supervisor", ["Dr. K. Mensah-Bonsu"], "-"],
    ])
  })
})

describe("the release list", () => {
  it("starts on No, and only a student answers it", async () => {
    const releases = async () =>
      (await world.view(team, team.kwaku)).releases.map(({ id, isChecked }) => [
        id,
        isChecked,
      ])

    expect(await releases()).toEqual([
      ["REL-01", false],
      ["REL-02", false],
      ["REL-03", false],
      ["REL-04", false],
    ])

    await world.tick(team, team.esi, "REL-02")

    expect(await releases()).toEqual([
      ["REL-01", false],
      ["REL-02", true],
      ["REL-03", false],
      ["REL-04", false],
    ])

    for (const actor of [team.lecturer, await addReader("Observer")]) {
      expect(await refused(world.tick(team, actor, "REL-01"))).toBe(
        "Only a student on the team can do this."
      )
    }

    expect(await refused(world.tick(team, team.yaw, "REL-01"))).toBe(
      "Page not found"
    )
    expect(await refused(world.tick(team, team.kwaku, "REL-05"))).toBe(
      "Page not found"
    )
  })

  it("the same answer again changes nothing", async () => {
    await world.tick(team, team.esi, "REL-01")

    const before = await database.select().from(phaseReleases)

    await world.tick(team, team.kwaku, "REL-01")

    expect(await database.select().from(phaseReleases)).toEqual(before)
  })
})

describe("signing", () => {
  it("waits for the screens, the checks and the release list", async () => {
    const CANNOT_SIGN = "This phase cannot be signed yet."
    const sign = () => refused(world.sign(team, team.esi, "DE"))

    expect(await sign()).toBe(CANNOT_SIGN)

    await world.complete(team)
    await world.tick(team, team.kwaku, "REL-01", false)
    expect(await sign()).toBe(CANNOT_SIGN)

    await world.tick(team, team.kwaku, "REL-01")
    await world.edit(team, team.kwaku, MASTER_SPEC, (payload) =>
      withCell(payload, "conflicts", 1, { status: "Open" })
    )
    expect(await sign()).toBe(CANNOT_SIGN)

    await world.edit(team, team.kwaku, MASTER_SPEC, (payload) =>
      withCell(payload, "conflicts", 1, { status: "Closed" })
    )
    await world.save(team, team.kwaku, DESIGN_BRIEF, {
      ...BRIEF,
      gapIdentified: "",
    })
    expect(await sign()).toBe(CANNOT_SIGN)
    expect(await world.signatures(team)).toEqual([])
  })

  it("keeps who, when and the comment, from the server", async () => {
    await world.complete(team)
    await world.sign(team, team.esi, "DE", { comment: "  Checked twice. " })

    expect(await rowOf("DE")).toMatchObject({
      names: ["Esi Mansah"],
      decision: "Approved",
      isChanged: false,
      date: NOW,
      comment: "Checked twice.",
    })
    expect((await rowOf("DE", team.esi)).signAs).toBeUndefined()
    expect(await refused(world.sign(team, team.esi, "DE"))).toBe(
      "This was signed already."
    )
    expect(
      await refused(
        world.sign(team, team.kwaku, "PL", { comment: "x".repeat(501) })
      )
    ).toContain("Use at most 500 characters.")
  })

  it("is for a student who holds that role, and nobody else", async () => {
    await world.complete(team)

    expect(await refused(world.sign(team, team.kwaku, "DE"))).toBe(
      "Only a DE Design Lead can sign here."
    )

    for (const actor of [
      team.lecturer,
      await addReader("Observer"),
      await addReader("Mentor"),
    ]) {
      expect(await refused(world.sign(team, actor, "DE"))).toBe(
        "Only a DE Design Lead can sign here."
      )
    }

    expect(await refused(world.sign(team, team.yaw, "DE"))).toBe(
      "Page not found"
    )
    // A role that signs nothing here.
    expect(await refused(world.sign(team, team.kwaku, "TE"))).toBe(
      "Page not found"
    )
  })

  it("is once for each role someone holds, and once for two who hold one", async () => {
    await database
      .insert(personProjectRoles)
      .values([{ projectId: team.id, personId: team.kwaku, role: "DE" }])
    await world.complete(team)
    await world.sign(team, team.kwaku, "PL")

    expect(await rowOf("DE")).toMatchObject({
      decision: "Pending",
      names: ["Esi Mansah", "Kwaku Boateng"],
      signAs: "DE",
    })

    await world.sign(team, team.kwaku, "DE")
    expect(await rowOf("DE")).toMatchObject({
      decision: "Approved",
      names: ["Kwaku Boateng"],
    })
    expect(await refused(world.sign(team, team.esi, "DE"))).toBe(
      "This was signed already."
    )
  })

  it("is refused for work that changed since the page was opened", async () => {
    await world.complete(team)

    const { version } = await world.view(team, team.esi)

    await world.editUnit(team, team.kwaku, "kg/h")

    const { signPhase } = await import("./sign-phase")

    expect(
      await refused(
        signPhase({
          ctx: ctx(team.esi),
          input: {
            projectId: team.id,
            workbook: "02A",
            role: "DE",
            version,
            comment: "",
          },
        })
      )
    ).toBe("The work changed. Reload the page, then sign.")
  })
})

describe("whether a signature still counts", () => {
  beforeEach(async () => {
    await world.complete(team)
    await world.sign(team, team.esi, "DE")
  })

  const counts = async () => {
    const { decision, isChanged } = await rowOf("DE")

    return decision === "Approved" && !isChanged
  }

  it("not once someone edits a screen, and it is signed again", async () => {
    await world.editUnit(team, team.kwaku, "kg/h")

    expect(await rowOf("DE", team.esi)).toMatchObject({
      decision: "Pending",
      isChanged: true,
      signAs: "DE",
      date: undefined,
    })
    // Also when the old values are put back.
    await world.editUnit(team, team.kwaku, "kg/hr")
    expect(await counts()).toBe(false)

    await world.sign(team, team.esi, "DE")
    expect(await counts()).toBe(true)
    expect(await world.signatures(team)).toHaveLength(1)
  })

  it("still, when a screen is saved with nothing changed", async () => {
    await world.edit(team, team.kwaku, MASTER_SPEC, (payload) => payload)

    expect(await counts()).toBe(true)
  })

  it("not once a release row changes, also when it is changed back", async () => {
    await world.tick(team, team.kwaku, "REL-01", false)
    expect(await counts()).toBe(false)

    await world.tick(team, team.kwaku, "REL-01")
    expect(await counts()).toBe(false)
  })

  it("still, when a limit changes, but the checks are worked out again", async () => {
    await world.openParts(team)
    await world.sign(team, team.esi, "DE", { workbook: "02E" })
    await world.setLimit(team, "budget_cap", "4000")

    const { signOffs, checks } = await world.view(team, team.esi, "02E")

    expect(signOffs.find(({ key }) => key === "DE")).toMatchObject({
      decision: "Approved",
      isChanged: false,
    })
    expect(checks.find(({ id }) => id === "G-5.2")!.problem).toBe(
      "The parts cost GHS 4,125, GHS 125 over the budget cap."
    )
  })

  it("still, under their name, when they leave the team", async () => {
    await leaveProject({ ctx: ctx(team.esi), input: { projectId: team.id } })

    expect(await rowOf("DE")).toMatchObject({
      decision: "Approved",
      names: ["Esi Mansah"],
      problem:
        "Nobody is DE Design Lead. The project lead can give someone the role.",
    })
  })

  it("not once the route changed and changed back: nothing signed or ticked is left, the drafts are", async () => {
    const drafts = await world.records(team)

    await world.changeRoute(team, "new_line", "AC-PR-B")

    expect(await world.phaseState(team)).toBeUndefined()
    expect(await world.signatures(team)).toEqual([])
    expect(await database.select().from(phaseReleases)).toEqual([])
    expect(
      (await world.auditLines(team.id)).filter(
        ({ field, newValue }) =>
          field.startsWith("signature.") && newValue === null
      )
    ).toEqual([
      {
        action: "updated",
        field: "signature.02A.DE",
        oldValue: {
          personId: team.esi,
          signedAt: NOW.toISOString(),
          comment: null,
        },
        newValue: null,
        reason: "The route changed.",
      },
    ])

    await world.changeRoute(team, "machine", "AC-PD")
    await world.propose(team.id, team.kwaku)
    await world.agree(team.id, team.lecturer)

    const view = await world.view(team, team.kwaku)

    expect(await world.records(team)).toEqual(drafts)
    expect(view.screens.map(({ wrong, state }) => [state, wrong])).toEqual(
      Array.from({ length: 8 }, () => ["draft", 0])
    )
    expect(view.releases.some(({ isChecked }) => isChecked)).toBe(false)
    expect(view.signOffs.every(({ decision }) => decision === "Pending")).toBe(
      true
    )
    expect(view.signOffs.some(({ isChanged }) => isChanged)).toBe(false)
  })
})

describe("submitting", () => {
  it("any student may, once all is there, and the supervisor is told", async () => {
    await world.complete(team)
    await world.signAll(team)

    const { checks, isReadyToSubmit } = await world.view(team, team.abena)

    expect(isReadyToSubmit).toBe(true)
    await world.quiet()
    await submit(team.abena)

    expect(await world.phaseState(team)).toBe("in_review")
    expect(await world.statesOf(team)).toEqual(inEveryScreen("submitted"))

    const [submission, ...none] = await world.submissions(team)

    expect(none).toEqual([])
    expect(submission).toMatchObject({
      submittedBy: team.abena,
      submittedAt: NOW,
      decision: null,
      checkResults: checks,
      limitValues: {
        ...startingLimits,
        budget_cap: 4200,
        max_dry_mass: 65,
      },
    })
    expect(
      (await world.signatures(team)).map(({ role, submissionId }) => [
        role,
        submissionId,
      ])
    ).toEqual([
      ["PL", submission!.id],
      ["DE", submission!.id],
      ["AN", submission!.id],
    ])
    expect(await world.bellOf(team.lecturer)).toEqual([
      {
        kind: "phase_submitted",
        title: "P1 of Peeler waits for your review",
        text: "Submitted by Abena Darkoa",
        path: phasePath(team.id, "02A"),
      },
    ])
    expect(world.sent()).toEqual([
      [
        "supervisor.cl3@university.example",
        "P1 of Peeler waits for your review",
      ],
    ])

    for (const student of [team.kwaku, team.esi, team.abena]) {
      expect(await world.bellOf(student)).toEqual([])
    }
  })

  it("is saved though its email cannot be sent", async () => {
    await world.complete(team)
    await world.signAll(team)

    world.transport().send = async () => {
      throw new Error("The provider is down")
    }

    await submit()

    expect(await world.phaseState(team)).toBe("in_review")
  })

  it("is only for a student of the team", async () => {
    await world.complete(team)
    await world.signAll(team)

    for (const actor of [team.lecturer, await addReader("Observer")]) {
      expect(await refused(submit(actor))).toBe(
        "Only a student on the team can do this."
      )
    }

    expect(await refused(submit(team.yaw))).toBe("Page not found")
    await nothingMoved()
  })

  it.each<[string, () => Promise<object | void>]>([
    [
      "an answer is empty",
      () =>
        world.save(team, team.kwaku, DESIGN_BRIEF, {
          ...BRIEF,
          primaryObjective: "",
        }),
    ],
    ["a check fails", () => world.editUnit(team, team.kwaku, "TBD")],
    ["a release row is No", () => world.tick(team, team.esi, "REL-02", false)],
    [
      "the work changed since it was signed",
      () => world.editUnit(team, team.kwaku, "kg/h"),
    ],
  ])("is refused when %s, whatever the page showed", async (_, change) => {
    await world.complete(team)
    await world.signAll(team)
    await change()

    expect((await world.view(team, team.kwaku)).isReadyToSubmit).toBe(false)
    expect(await refused(submit())).toBe(CANNOT)
    await nothingMoved()
  })

  it("is refused while one of the roles has not signed", async () => {
    await world.complete(team)
    await world.sign(team, team.kwaku, "PL")
    await world.sign(team, team.esi, "DE")

    expect(await refused(submit())).toBe(CANNOT)
    await nothingMoved()
  })

  it("names a role that nobody holds", async () => {
    await world.complete(team)
    await dropRole("AN")

    expect(await refused(submit())).toBe(
      "Nobody is AN Analysis & Simulation Engineer. The project lead can give someone the role."
    )
    expect((await rowOf("AN")).problem).toBe(
      "Nobody is AN Analysis & Simulation Engineer. The project lead can give someone the role."
    )
    await nothingMoved()
  })

  it("needs a confirmed supervisor", async () => {
    await world.complete(team)
    await world.signAll(team)
    await unconfirm()

    expect(await refused(submit())).toBe(
      "Your supervisor is not confirmed yet."
    )
    expect((await rowOf("SUP")).problem).toBe(
      "Your supervisor is not confirmed yet."
    )
    expect((await world.view(team, team.kwaku)).isReadyToSubmit).toBe(false)
    await nothingMoved()
  })

  it("is refused in a phase with no screens built, and so is signing", async () => {
    // Every phase has screens, so one of them loses its own for this test.
    const all = registry.tools.listTools()

    const listed = vi
      .spyOn(registry, "listTools")
      .mockImplementation(() =>
        all.filter(({ workbook }) => workbook !== "04G")
      )

    onTestFinished(() => listed.mockRestore())
    await world.setWorkspace(team.workspace, { plan: "capstone_pro" })

    const id = await world.start(team.kwaku, team.workspace, {
      title: "Research",
      output: "research",
    })

    await world.makeReady(id, team.kwaku, team.lecturer)

    await database
      .insert(projectPhases)
      .values(
        (["04A", "04B", "04C", "04D", "04E", "04F", "04G"] as const).map(
          (workbook) => ({
            projectId: id,
            workbook,
            state:
              workbook === "04G" ? ("open" as const) : ("approved" as const),
            openedAt: NOW,
            approvedAt: workbook === "04G" ? null : NOW,
          })
        )
      )
      .onConflictDoUpdate({
        target: [projectPhases.projectId, projectPhases.workbook],
        set: { state: "approved", approvedAt: NOW },
      })

    const research = { ...team, id }
    const NOT_READY = "The screens of this phase are not ready yet."

    expect((await world.view(research, team.kwaku, "04G")).noScreens).toBe(
      NOT_READY
    )
    expect(await refused(world.submit(research, team.kwaku, NOW, "04G"))).toBe(
      NOT_READY
    )
    expect(
      await refused(world.sign(research, team.kwaku, "PL", { workbook: "04G" }))
    ).toBe(NOT_READY)
  })

  it("twice at once saves one submission", async () => {
    await world.complete(team)
    await world.signAll(team)

    const answers = await Promise.all(
      [team.kwaku, team.esi].map((actor) => refused(submit(actor)))
    )

    expect(answers.toSorted()).toEqual([
      "This phase was already submitted.",
      "it was not refused",
    ])
    expect(await world.submissions(team)).toHaveLength(1)
  })

  it("and a save at the same moment: the first one counts", async () => {
    await world.complete(team)
    await world.signAll(team)

    const [submitted, saved] = await Promise.all([
      refused(submit()),
      refused(world.editUnit(team, team.esi, "kg/h")),
    ])

    // Never both, and never neither.
    expect([
      ["it was not refused", "This phase is not open."],
      [CANNOT, "it was not refused"],
    ]).toContainEqual([submitted, saved])
  })
})

describe("while a phase is in review", () => {
  beforeEach(() => world.submitted(team))

  it("no screen is started or saved, no row ticked and nothing signed", async () => {
    expect(await refused(world.editUnit(team, team.kwaku, "kg/h"))).toBe(
      "This phase is not open."
    )
    // The engine's own way, past Academy's.
    await expect(
      createRecord({
        ctx: ctx(team.kwaku),
        input: { projectId: team.id, toolId: DESIGN_BRIEF },
      })
    ).rejects.toThrow()
    expect(await refused(world.tick(team, team.kwaku, "REL-01", false))).toBe(
      "This phase was already submitted."
    )
    expect(await refused(world.sign(team, team.esi, "DE"))).toBe(
      "This phase was already submitted."
    )
    expect(await refused(submit())).toBe("This phase was already submitted.")
  })

  it("its page shows what was signed, and only the supervisor may decide", async () => {
    const theirs = await world.view(team, team.lecturer)

    expect(theirs.may).toEqual({
      fillIn: false,
      checkCompleteness: false,
      decide: true,
      approve: true,
    })
    expect(theirs.signOffs.map(({ key, decision }) => [key, decision])).toEqual(
      [
        ["PL", "Approved"],
        ["DE", "Approved"],
        ["AN", "Approved"],
        ["SUP", "Pending"],
      ]
    )
    expect(theirs.reviews).toEqual([])
    expect((await world.view(team, team.kwaku)).may).toEqual({
      fillIn: false,
      checkCompleteness: false,
      decide: false,
      approve: false,
    })
  })

  it("nothing can be done on it once the project is closed", async () => {
    await closeProject({
      ctx: ctx(team.kwaku),
      input: { projectId: team.id, reason: "The team stopped." },
    })

    const CLOSED = "This project is closed."

    expect(await world.phaseState(team)).toBe("in_review")
    expect((await world.view(team, team.lecturer)).may.decide).toBe(false)

    for (const change of [
      () => world.approve(team, team.lecturer),
      () => world.sendBack(team, team.lecturer),
      () => world.setLimit(team, "budget_cap", "9000"),
      () => world.tick(team, team.kwaku, "REL-01", false),
      () => world.submit(team, team.kwaku),
      () => world.sign(team, team.esi, "DE"),
    ]) {
      expect(await refused(change())).toBe(CLOSED)
    }
  })
})

describe("the first submission", () => {
  it("fixes the form and the route for good, also once it is sent back", async () => {
    const FIXED =
      "The first phase has been submitted, so the form cannot change."

    expect((await world.detailsOf(team.id)).firstPhaseSubmittedAt).toBeNull()
    await world.submitted(team)
    expect((await world.detailsOf(team.id)).firstPhaseSubmittedAt).toEqual(NOW)

    const change = () => [
      refused(world.changeRoute(team, "machine")),
      refused(world.changeRoute(team, "new_line", "AC-PR-B")),
    ]

    expect(await Promise.all(change())).toEqual([FIXED, FIXED])
    await world.sendBack(team, team.lecturer)
    expect(await Promise.all(change())).toEqual([FIXED, FIXED])

    // A later submission keeps the first time.
    await world.signAll(team)
    await submit()
    expect((await world.detailsOf(team.id)).firstPhaseSubmittedAt).toEqual(NOW)
  })
})

describe("the engine's steps on a group of records", () => {
  const ids = async () => (await world.records(team)).map(({ id }) => id)

  const run = <Result>(
    step: (at: {
      ctx: Parameters<typeof unsafeSubmitGroupIn>[0]["ctx"]
      input: { projectId: string; recordIds: string[] }
    }) => Promise<Result>,
    actor: string,
    recordIds: string[]
  ) =>
    database.transaction((transaction) =>
      step({
        ctx: { transaction, actor },
        input: { projectId: team.id, recordIds },
      })
    )

  it("submit all of them, or none when one is refused", async () => {
    await world.save(team, team.kwaku, DESIGN_BRIEF, BRIEF)
    await world.save(team, team.kwaku, LIFE_PHASE_REQS, {
      requirements: [{ statement: "Peel" }],
    })

    const before = await world.records(team)

    const answer = await run(
      unsafeSubmitGroupIn,
      team.kwaku,
      await ids()
    ).catch((error: Error) => refusal(error))

    expect(answer).toMatchObject({ status: "invalid" })
    expect(await world.records(team)).toEqual(before)
  })

  it("send back and approve only what was submitted, and never one's own", async () => {
    await world.save(team, team.kwaku, DESIGN_BRIEF, BRIEF)
    await world.save(team, team.kwaku, LIFE_PHASE_ANALYSIS, sampleLifePhases)

    const all = await ids()

    const back = (reason: string) =>
      run(
        ({ ctx: context, input }) =>
          unsafeSendBackGroupIn({ ctx: context, input: { ...input, reason } }),
        team.lecturer,
        all
      )

    expect(await refused(back("Again"))).toContain("cannot be sent back")
    expect(
      await refused(run(unsafeApproveGroupIn, team.lecturer, all))
    ).toContain("cannot be approved")

    await run(unsafeSubmitGroupIn, team.kwaku, all)
    expect(await refused(back(" "))).toBe("Say what needs changing")
    expect(await refused(run(unsafeApproveGroupIn, team.kwaku, all))).toBe(
      "The person who submitted this record cannot approve it"
    )
    await run(unsafeApproveGroupIn, team.lecturer, all)
    expect(await world.statesOf(team)).toEqual([
      [DESIGN_BRIEF, "locked"],
      [LIFE_PHASE_ANALYSIS, "locked"],
    ])
  })

  it("reopen only what is locked, all of it or none, with no reason on the line", async () => {
    await world.submitted(team)
    await world.approve(team, team.lecturer)

    const before = await world.records(team)
    const recordIds = before.map(({ id }) => id)

    const reopen = () =>
      database.transaction((transaction) =>
        unsafeReopenGroupIn({
          ctx: { transaction, actor: team.lecturer },
          input: { projectId: team.id, recordIds },
        })
      )

    await database
      .update(toolRecords)
      .set({ state: "submitted" })
      .where(eq(toolRecords.id, before.at(-1)!.id))
    expect(await refused(reopen())).toBe(
      "A submitted record cannot be reopened"
    )
    expect(await world.statesOf(team)).toEqual([
      ...inEveryScreen("locked").slice(0, -1),
      [CYCLE_PLAN, "submitted"],
    ])

    await database
      .update(toolRecords)
      .set({ state: "locked" })
      .where(eq(toolRecords.id, before.at(-1)!.id))
    await reopen()

    const after = await world.records(team)

    expect(after.map(({ state }) => state)).toEqual(
      Array.from({ length: 8 }, () => "draft")
    )
    expect(after.map(({ payload }) => payload)).toEqual(
      before.map(({ payload }) => payload)
    )

    for (const [index, { updatedAt }] of after.entries()) {
      expect(updatedAt.getTime()).toBeGreaterThan(
        before[index]!.updatedAt.getTime()
      )
    }

    expect(
      (await world.auditLines(team.id)).filter(
        ({ oldValue, newValue }) =>
          oldValue === "locked" && newValue === "draft"
      )
    ).toMatchObject(
      recordIds.map(() => ({
        action: "transitioned",
        field: "state",
        reason: null,
      }))
    )
  })

  it("refuse a record of another project", async () => {
    await world.save(team, team.kwaku, DESIGN_BRIEF, BRIEF)

    expect(
      await refused(
        run(unsafeSubmitGroupIn, team.kwaku, [
          ...(await ids()),
          "00000000-0000-4000-8000-000000000009",
        ])
      )
    ).toBe("Not every record is on this project")
    expect(await world.statesOf(team)).toEqual([[DESIGN_BRIEF, "draft"]])
  })
})
