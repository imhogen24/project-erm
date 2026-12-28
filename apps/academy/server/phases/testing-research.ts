import { and, eq } from "drizzle-orm"

import { phaseSubmissions, projectPhases } from "@/db/schema"
import type { PhaseState } from "@/db/project-lists"
import type { Workbook } from "@/db/workbook-list"
import { tableOf } from "@/lib/gate"
import type { ThesisOnlyFields } from "@/lib/phase-fields"
import { phaseSigners, type PhaseWorkbook } from "@/lib/phase-signers"
import { ANALYSIS_AND_NCR, RISK_AND_GO_NO_GO } from "@/lib/tool-id"
import { fillExperiments } from "@/scripts/db/seed-experiments"
import { fillProof } from "@/scripts/db/seed-proof"
import { feasibilityAnswers } from "@/scripts/db/seed-feasibility"
import { limitsNow } from "@/server/limits/read-limits"

import { openThesisOnly } from "./decide-phase"
import { createReviewWorld, type Team } from "./testing"
import { at } from "./testing-marks"
import { submitThesis } from "./testing-thesis"

export const FEASIBLE = "Feasible"

export const CONDITIONALLY_FEASIBLE = "Conditionally Feasible"

export const NOT_FEASIBLE = "Not Currently Feasible"

export const NO_EVIDENCE = "Insufficient Evidence to Conclude"

export const REASON = "The heater alone costs more than the whole budget."

export const BASIS = "Only three drying runs."

// The projects of the tests about bad results: research whose first four phases
// are approved with no submission, and whose fifth is open. Kwaku leads, Esi is DE, and
// Abena AN and TE.
export function createResearchWorld() {
  const world = createReviewWorld()
  const { database, ctx } = world

  let team: Team

  // Puts a phase in a state without what leads there. Each opened after the one before.
  async function putPhase(workbook: Workbook, state: PhaseState, minutes = 0) {
    const values = { state, openedAt: at(minutes), approvedAt: at(minutes) }

    await database
      .insert(projectPhases)
      .values({ projectId: team.id, workbook, ...values })
      .onConflictDoUpdate({
        target: [projectPhases.projectId, projectPhases.workbook],
        set: values,
      })
  }

  const opened = world.once(async () => {
    const who = await world.setUp()

    await world.setWorkspace(who.workspace, { plan: "capstone_pro" })

    const id = await world.start(who.kwaku, who.workspace, {
      title: "Dryer",
      output: "research",
      researchFirst: "",
    })

    team = { ...who, id }
    await world.join(id, who.kwaku, who.esi, ["DE"])
    await world.join(id, who.kwaku, who.abena, ["AN", "TE"])
    await world.makeReady(id, who.kwaku, who.lecturer)

    for (const [index, workbook] of (
      ["04A", "04B", "04C", "04D"] as const
    ).entries()) {
      await putPhase(workbook, "approved", index - 10)
    }

    await database
      .insert(projectPhases)
      .values({ projectId: id, workbook: "04E", openedAt: at(-5) })
    await world.quiet()

    return team
  })

  // A new project, which every function here is about.
  async function begin(): Promise<Team> {
    team = await opened()

    return team
  }

  // Fills in every screen of the fifth phase to go with the verdict. A row that is there
  // keeps its ID.
  async function say(verdict: string, basis = BASIS) {
    if (
      (verdict === FEASIBLE || verdict === CONDITIONALLY_FEASIBLE) &&
      (await limitsNow(database, team.id)).capex_ceiling === null
    ) {
      await world.setLimit(team, "capex_ceiling", "265000")
    }

    const saved = new Set(
      (await world.records(team)).map(({ toolId }) => toolId)
    )

    for (const { toolId, values } of feasibilityAnswers(verdict, basis)) {
      await (saved.has(toolId)
        ? world.edit(team, team.kwaku, toolId, (payload) => ({
            ...payload,
            ...Object.fromEntries(
              Object.entries(values).map(([key, value]) => [
                key,
                Array.isArray(value)
                  ? value.map((row, index) => ({
                      ...tableOf(payload, key)[index],
                      ...tableOf(values, key)[index],
                    }))
                  : value,
              ])
            ),
          }))
        : world.save(team, team.kwaku, toolId, values))
    }
  }

  // Fills in the experiments, with a test plan that the supervisor approved.
  const test = (outcome: "Supported" | "Refuted") =>
    fillExperiments({
      projectId: team.id,
      outcome,
      save: (toolId, values) => world.save(team, team.kwaku, toolId, values),
      team: ctx(team.kwaku),
      lecturer: ctx(team.lecturer),
      now: at(0),
    })

  // Says Yes to the release list, signs by whoever holds each role, and submits.
  async function hand(workbook: PhaseWorkbook, minutes: number) {
    await world.tickAll(team, team.kwaku, workbook)

    for (const [role] of phaseSigners[workbook]) {
      const signer =
        role === "PL" ? team.kwaku : role === "DE" ? team.esi : team.abena

      await world.sign(team, signer, role, { workbook })
    }

    await world.submit(team, team.kwaku, at(minutes), workbook)
  }

  async function submitP5(verdict: string, minutes = 1) {
    await say(verdict)
    await hand("04E", minutes)
  }

  async function submitP6(verdict: "Supported" | "Refuted", minutes: number) {
    await test(verdict)
    await hand("04F", minutes)
  }

  // Fills in the proof of concept, under the budget its supervisor sets, and hands it in.
  async function submitP7(minutes: number) {
    await world.setLimit(team, "max_poc_budget", "12500")
    await fillProof({
      database,
      projectId: team.id,
      save: (toolId, values) => world.save(team, team.kwaku, toolId, values),
    })
    await hand("04G", minutes)
  }

  const waitingOf = async (workbook: Workbook) =>
    (await world.submissions(team)).findLast(
      (each) => each.workbook === workbook
    )?.id ?? "00000000-0000-4000-8000-000000000009"

  const thesisOnly = async (
    minutes = 2,
    {
      actor = team.lecturer,
      workbook = "04E",
      submissionId,
      ...fields
    }: Partial<ThesisOnlyFields> & {
      actor?: string
      workbook?: Workbook
      submissionId?: string
    } = {}
  ) =>
    openThesisOnly({
      ctx: ctx(actor),
      input: {
        projectId: team.id,
        workbook,
        submissionId: submissionId ?? (await waitingOf(workbook)),
        usedUp: ["budget"],
        reason: REASON,
        ...fields,
      },
      now: at(minutes),
    })

  const approve = (minutes: number, workbook: Workbook = "04E") =>
    world.approve(team, team.lecturer, { workbook, now: at(minutes) })

  // Opens an approved phase for a change, which takes two minutes.
  async function reopen(minutes: number, workbook: "04E" | "04F" = "04E") {
    await world.ask(team, team.kwaku, {
      workbook,
      screens: [workbook === "04E" ? RISK_AND_GO_NO_GO : ANALYSIS_AND_NCR],
      now: at(minutes),
    })
    await world.reopen(team, team.lecturer, at(minutes + 1))
  }

  // Changes the fifth phase and has it approved again, in ten minutes.
  async function changeP5(verdict: string, minutes: number, basis?: string) {
    await reopen(minutes)
    await say(verdict, basis)
    await hand("04E", minutes + 2)
    await approve(minutes + 3)
  }

  // As if the last phase was submitted, with its chapters.
  async function putInReview(workbook: Workbook, minutes: number) {
    await putPhase(workbook, "in_review", minutes)
    await database.insert(phaseSubmissions).values({
      projectId: team.id,
      workbook,
      submittedBy: team.kwaku,
      submittedAt: at(minutes),
      checkResults: [],
      limitValues: {},
    })
    await submitThesis(database, {
      projectId: team.id,
      track: "AC-RD",
      workbook,
      by: team.kwaku,
      at: at(minutes),
    })
  }

  // Every opened phase from the fifth on with its stored state.
  async function states() {
    const rows = await database
      .select()
      .from(projectPhases)
      .where(and(eq(projectPhases.projectId, team.id)))
      .orderBy(projectPhases.workbook)

    return Object.fromEntries(
      rows.slice(4).map(({ workbook, state }) => [workbook, state])
    )
  }

  const page = (workbook: Workbook = "04E", actor = team.kwaku) =>
    world.view(team, actor, workbook)

  return {
    ...world,
    begin,
    putPhase,
    putInReview,
    say,
    test,
    hand,
    submitP5,
    submitP6,
    submitP7,
    thesisOnly,
    approveAt: approve,
    reopenAt: reopen,
    changeP5,
    states,
    page,
  }
}
