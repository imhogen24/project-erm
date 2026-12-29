import type { JsonObject } from "@imhogen/engine/db/schema"
import { and, eq, ne } from "drizzle-orm"

import {
  notifications,
  phaseSubmissions,
  projectPhases,
  projects,
} from "@/db/schema"
import type { ClosingChoice } from "@/lib/closing-choice"
import { routes } from "@/lib/project-routes"
import { sampleResearchVault } from "@/scripts/db/research-closing-answers"
import { payFee } from "@/server/closing-fee/pay-fee"
import { recordCharge } from "@/server/closing-fee/record-charge"
import { startPayment } from "@/server/closing-fee/start-payment"
import { takePaidDesign } from "@/server/closing-fee/take-paid-design"
import { createFakeProvider } from "@/server/payments/fake"
import { approvePhase } from "@/server/phases/decide-phase"
import type { Team } from "@/server/phases/testing"
import { at } from "@/server/phases/testing-marks"
import { createResearchWorld, FEASIBLE } from "@/server/phases/testing-research"
import { closeResearch } from "@/server/phases/testing-research-closing"
import { submitThesis } from "@/server/phases/testing-thesis"
import { closeProject } from "@/server/projects/close-project"

import { readLinked, readStart } from "./read-linked"
import { startLinked } from "./start-linked"

// What should follow, as the sample has it: HND-01 is a product design, HND-02 a new line
// and HND-03 later work.
export const HANDED_ON: JsonObject = {
  handoffs: sampleResearchVault.handoffs!,
  designTargets: sampleResearchVault.designTargets!,
  lineBasis: sampleResearchVault.lineBasis!,
}

export const BOTH: ClosingChoice = {
  bought: "research_with_design",
  how: "one",
}

export const ALONE: ClosingChoice = { bought: "project", how: "one" }

// Research with a real P8.3, whose every phase is approved through the app's own steps, and
// the designs that start from it.
export function createResearchDesignWorld() {
  const world = createResearchWorld()
  const { database, ctx } = world
  const provider = createFakeProvider()

  // With its first seven phases approved, on Academy Free.
  const proven = world.once(async (): Promise<Team> => {
    const team = await world.begin()

    await world.submitP5(FEASIBLE)
    await world.approveAt(2)
    await world.submitP6("Supported", 3)
    await world.approveAt(4, "04F")
    await world.submitP7(5)
    await world.approveAt(6, "04G")
    await world.setWorkspace(team.workspace, { plan: "academy_free" })
    // The other project of this world would take the only place.
    await database
      .update(projects)
      .set({ status: "closed" })
      .where(ne(projects.id, team.id))

    return team
  })

  // The fee of a project, paid by its leader on the provider's page.
  async function pay(
    { id, kwaku }: { id: string; kwaku: string },
    choice: ClosingChoice
  ) {
    const input = { projectId: id }

    await startPayment({
      ctx: ctx(kwaku),
      input: { ...input, choice },
      now: at(20),
    })
    await payFee({ ctx: ctx(kwaku), input, provider, now: at(20) })

    const { reference } = provider.pages.at(-1)!

    provider.pay(reference)
    await recordCharge({ database, provider, now: at(20) }, reference)
  }

  const signersOf = (team: Team) =>
    [
      ["PL", team.kwaku],
      ["DE", team.esi],
      ["TE", team.abena],
    ] as const

  // To its final approval, with its fee paid first.
  const finish = (
    team: Team,
    {
      vault = HANDED_ON,
      choice = ALONE,
    }: { vault?: JsonObject; choice?: ClosingChoice } = {}
  ) =>
    closeResearch(database, {
      projectId: team.id,
      leader: team.kwaku,
      supervisor: team.lecturer,
      signers: signersOf(team),
      now: at(21),
      vault,
      beforeApproval: () => pay(team, choice),
    })

  const listOf = (team: Team, actor = team.kwaku) =>
    readLinked({ ctx: ctx(actor), input: { projectId: team.id } })

  const formOf = (team: Team, resultId: string) =>
    readStart({ ctx: ctx(team.kwaku), input: { projectId: team.id, resultId } })

  // Started as its page does it.
  async function start(team: Team, resultId: string): Promise<string> {
    const form = await formOf(team, resultId)

    if (form.refused !== undefined) {
      throw new Error(form.refused)
    }

    return startAnyway(team, resultId, form.startsAs)
  }

  // A direct call, whatever the page says.
  const startAnyway = async (
    team: Team,
    resultId: string,
    form: Partial<Parameters<typeof startLinked>[0]["input"]["form"]> = {}
  ) =>
    (
      await startLinked({
        ctx: ctx(team.kwaku),
        input: {
          projectId: team.id,
          resultId,
          form: {
            title: "A design",
            problemStatement: "A problem that is long enough to be taken.",
            academicLevel: "final_year_capstone",
            output: "machine",
            researchFirst: "no",
            teamKind: "independent",
            group: "",
            ...form,
            defenceDate: "2027-12-01",
            durationWeeks: "16",
          },
          students: [team.kwaku, team.esi, team.abena],
        },
        now: at(30),
      })
    ).projectId

  const projectOf = async (projectId: string) =>
    (
      await database.select().from(projects).where(eq(projects.id, projectId))
    )[0]!

  // The supervisor accepts a design, and its last phase waits for the final approval
  // with every answer it needs.
  async function bringToLastPhase(team: Team, projectId: string) {
    await world.accept(projectId, team.lecturer)

    const { serviceTrack: track } = await projectOf(projectId)
    const { phases } = routes[track]
    const { workbook } = phases.at(-1)!

    await database.insert(projectPhases).values(
      phases.map((phase) => ({
        projectId,
        workbook: phase.workbook,
        openedAt: at(32),
        ...(phase.workbook === workbook
          ? { state: "in_review" as const }
          : { state: "approved" as const, approvedAt: at(32) }),
      }))
    )

    const [submission] = await database
      .insert(phaseSubmissions)
      .values({
        projectId,
        workbook,
        submittedBy: team.kwaku,
        submittedAt: at(33),
        checkResults: [],
        limitValues: {},
      })
      .returning()

    await submitThesis(database, {
      projectId,
      track,
      workbook,
      by: team.kwaku,
      at: at(33),
    })

    return () =>
      approvePhase({
        ctx: ctx(team.lecturer),
        input: { projectId, workbook, submissionId: submission!.id },
        now: at(34),
      })
  }

  // The supervisor accepts a design and its calendar is agreed, so its first phase is open.
  async function bringToFirstPhase(team: Team, projectId: string) {
    await world.accept(projectId, team.lecturer)
    await world.propose(projectId, team.kwaku)
    await world.agree(projectId, team.lecturer)
  }

  const statusOf = async (projectId: string) =>
    (await projectOf(projectId)).status

  const takePaid = (team: Team, projectId: string) =>
    takePaidDesign({
      ctx: ctx(team.kwaku),
      input: { projectId },
      provider,
      now: at(33),
    })

  const closeEarly = (team: Team, projectId: string) =>
    closeProject({
      ctx: ctx(team.kwaku),
      input: { projectId, reason: "The semester ended" },
      now: at(40),
    })

  const readyNews = ({ id }: { id: string }) =>
    database
      .select()
      .from(notifications)
      .where(
        and(
          eq(notifications.projectId, id),
          eq(notifications.kind, "results_ready")
        )
      )

  return {
    ...world,
    provider,
    proven,
    pay,
    finish,
    signersOf,
    listOf,
    formOf,
    start,
    startAnyway,
    projectOf,
    statusOf,
    bringToFirstPhase,
    bringToLastPhase,
    takePaid,
    closeEarly,
    readyNews,
  }
}
