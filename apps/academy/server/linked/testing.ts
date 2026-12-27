import type { JsonObject } from "@imhogen/engine/db/schema"
import { asc, eq } from "drizzle-orm"

import { projectLinks, projects, serviceTracks } from "@/db/schema"
import type { ProjectForm } from "@/lib/project-fields"
import { EQUIPMENT_LIST } from "@/lib/tool-id"
import { sampleEquipment } from "@/scripts/db/seed-equipment"
import { movePhase, openPhase } from "@/server/phases/change-phases"
import { createReviewWorld, withCell, type Team } from "@/server/phases/testing"
import { changeRoles } from "@/server/projects/change-people"
import { closeProject } from "@/server/projects/close-project"
import { FORM, NOW } from "@/server/projects/testing"

import { linkRules, type LinkRules } from "./link-rules"
import { readLinked, readStart } from "./read-linked"
import { startLinked, type StartLinked } from "./start-linked"

export const BUY = "Buy (OEM/COTS)"

export const CUSTOM = "Custom (Route to AC-PD)"

export const PEELER = "Abrasive Drum Peeler (Food-Grade)"

// A line whose list of equipment is the sheet's: Kwaku leads it and is DE, Esi is AN,
// and the lecturer is the confirmed supervisor, on a free workspace.
export function createLinkedWorld() {
  const world = createReviewWorld()
  const { database, ctx } = world

  const minutes = (count: number) => new Date(NOW.getTime() + count * 60_000)

  // With the list of equipment open, and P3, which has no screens, approved.
  const openLine = world.once(async (): Promise<Team> => {
    const who = await world.setUpPeople()

    const id = await world.start(who.kwaku, who.workspace, {
      title: "HQCF Cassava Flour Line",
      output: "new_line",
    })

    await changeRoles({
      ctx: ctx(who.kwaku),
      input: { projectId: id, personId: who.kwaku, roles: ["DE"] },
    })
    await world.join(id, who.kwaku, who.esi, ["AN"])
    await world.makeReady(id, who.kwaku, who.lecturer)
    await database.transaction(async (transaction) => {
      const inside = { transaction, actor: who.lecturer, projectId: id }

      await movePhase(inside, {
        workbook: "03C",
        from: "open",
        to: "approved",
        now: NOW,
      })
      await openPhase(inside, { workbook: "03D", now: NOW })
    })

    return { ...who, id }
  })

  async function submitList(team: Team, now = NOW) {
    await world.sign(team, team.kwaku, "PL", { workbook: "03D" })
    await world.sign(team, team.kwaku, "DE", { workbook: "03D" })
    await world.sign(team, team.esi, "AN", { workbook: "03D" })
    await world.submit(team, team.kwaku, now, "03D")
  }

  const approveList = (team: Team, now = NOW) =>
    world.approve(team, team.lecturer, { workbook: "03D", now })

  // The line with the sheet's own list.
  const approvedLine = world.once(async () => {
    const team = await openLine()

    await world.save(team, team.kwaku, EQUIPMENT_LIST, sampleEquipment)
    await submitList(team)
    await approveList(team)

    return team
  })

  async function reopenList(team: Team) {
    await world.ask(team, team.kwaku, {
      workbook: "03D",
      screens: [EQUIPMENT_LIST],
      now: minutes(1),
    })
    await world.reopen(team, team.lecturer, minutes(2))
  }

  // One cell of the machine with this place in the list, EQ-01 being 0.
  const editMachine = (team: Team, place: number, cell: JsonObject) =>
    world.edit(team, team.kwaku, EQUIPMENT_LIST, (payload) =>
      withCell(payload, "equipment", place, cell)
    )

  // EQ-05 can be bought after all.
  async function approveWithoutPress(team: Team) {
    await reopenList(team)
    await editMachine(team, 4, { route: BUY })
    await submitList(team, minutes(3))
    await approveList(team, minutes(4))
  }

  // The form of the new project, as its page starts it, with the dates typed in.
  const formFor = (form: Partial<ProjectForm> = {}): ProjectForm => ({
    ...FORM,
    title: PEELER,
    problemStatement: `The line "HQCF Cassava Flour Line" needs a custom machine: ${PEELER}. Its duty is 1,150 kg/hr; <2% peel residue.`,
    ...form,
  })

  const startOne = async (
    team: Pick<Team, "id" | "kwaku" | "esi">,
    resultId = "EQ-02",
    {
      actor = team.kwaku,
      form = {},
      rules = linkRules,
      ...input
    }: Partial<Omit<StartLinked, "form">> & {
      actor?: string
      form?: Partial<ProjectForm>
      rules?: LinkRules
    } = {}
  ) =>
    (
      await startLinked({
        ctx: ctx(actor),
        input: {
          projectId: team.id,
          resultId,
          form: formFor(form),
          students: [team.kwaku, team.esi],
          ...input,
        },
        now: NOW,
        rules,
      })
    ).projectId

  const listOf = (
    team: Pick<Team, "id" | "kwaku">,
    actor = team.kwaku,
    rules = linkRules
  ) => readLinked({ ctx: ctx(actor), input: { projectId: team.id }, rules })

  // Each result with its status, and whether it can start.
  const shownOf = async (team: Pick<Team, "id" | "kwaku">) =>
    (await listOf(team)).rows.map(({ result, status, start }) => [
      result.id,
      status,
      start !== undefined && start.refused === undefined,
    ])

  const formOf = (
    team: Pick<Team, "id" | "kwaku">,
    resultId = "EQ-02",
    actor = team.kwaku,
    rules = linkRules
  ) =>
    readStart({
      ctx: ctx(actor),
      input: { projectId: team.id, resultId },
      rules,
    })

  const links = () =>
    database.select().from(projectLinks).orderBy(asc(projectLinks.startedAt))

  const projectOf = async (projectId: string) =>
    (
      await database.select().from(projects).where(eq(projects.id, projectId))
    )[0]!

  const setStatus = (
    projectId: string,
    status: (typeof projects.$inferSelect)["status"]
  ) =>
    database.update(projects).set({ status }).where(eq(projects.id, projectId))

  const closeEarly = (projectId: string, actor: string) =>
    closeProject({
      ctx: ctx(actor),
      input: { projectId, reason: "The semester ended" },
      now: NOW,
    })

  return {
    ...world,
    minutes,
    openLine,
    submitList,
    approveList,
    approvedLine,
    reopenList,
    editMachine,
    approveWithoutPress,
    formFor,
    startOne,
    listOf,
    shownOf,
    formOf,
    links,
    projectOf,
    setStatus,
    closeEarly,
    allRoutes: serviceTracks,
    // Every route open, as in the stages to come.
    openRules: { ...linkRules, open: serviceTracks },
  }
}
