import type { JsonObject } from "@imhogen/engine/db/schema"
import { asc, eq } from "drizzle-orm"

import { projectLinks, projects, serviceTracks } from "@/db/schema"
import { BUY, CUSTOM, DATASHEETS, EQUIPMENT, MACHINE } from "@/lib/equipment"
import { tableOf } from "@/lib/gate"
import type { ProjectForm } from "@/lib/project-fields"
import { EQUIPMENT_DATASHEETS, EQUIPMENT_SCHEDULE } from "@/lib/tool-id"
import { atKnust } from "@/scripts/db/seed-data"
import { linePhaseRecords } from "@/scripts/db/seed-energy-balance"
import {
  equipmentPhaseRecords,
  sampleSiteSupplyLimits,
} from "@/scripts/db/seed-equipment"
import { fillScreens } from "@/scripts/db/seed-screens"
import { changeLimit } from "@/server/limits/change-limit"
import { createReviewWorld, withCell, type Team } from "@/server/phases/testing"
import { changeRoles } from "@/server/projects/change-people"
import { closeProject } from "@/server/projects/close-project"
import { FORM, NOW } from "@/server/projects/testing"

import { linkRules, type LinkRules } from "./link-rules"
import { readLinked, readStart } from "./read-linked"
import { startLinked, type StartLinked } from "./start-linked"

export { BUY, CUSTOM }

export const PEELER = "Abrasive Drum Peeler (Food-Grade)"

// The samples are written by whoever leads the line, so nobody here has this name.
const writer = {
  name: "The leader",
  email: "leader@university.example",
  details: atKnust("student", "+233 20 000 0000"),
}

// A line whose machines and datasheets are the sheet's: Kwaku leads it and is DE, Esi is AN,
// and the lecturer is the confirmed supervisor, on a free workspace.
export function createLinkedWorld() {
  const world = createReviewWorld()
  const { database, ctx } = world

  const minutes = (count: number) => new Date(NOW.getTime() + count * 60_000)

  async function signFor(team: Team, workbook: "03C" | "03D") {
    await world.sign(team, team.kwaku, "PL", { workbook })
    await world.sign(team, team.kwaku, "DE", { workbook })
    await world.sign(team, team.esi, "AN", { workbook })
  }

  // With P4 open, and P3, which holds the sample line, approved.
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
    await fillScreens(
      database,
      { projectId: id, requestId: id, records: linePhaseRecords(writer) },
      async () => who.kwaku
    )

    const made = { ...who, id }

    await world.tickAll(made, who.kwaku, "03C")
    await signFor(made, "03C")
    await world.submit(made, who.kwaku, NOW, "03C")
    await world.approve(made, who.lecturer, { workbook: "03C", now: NOW })

    return made
  })

  // Sets the site power and water supply limits for P4.
  async function setSiteSupplyLimits(team: Team) {
    for (const entry of sampleSiteSupplyLimits) {
      await changeLimit({
        ctx: ctx(team.lecturer),
        input: { projectId: team.id, ...entry },
        now: NOW,
      })
    }
  }

  // Every screen of P4 that has no record yet, plus the two site supply limits.
  async function fillList(team: Team) {
    await setSiteSupplyLimits(team)
    await fillScreens(
      database,
      {
        projectId: team.id,
        requestId: team.id,
        records: equipmentPhaseRecords(writer),
      },
      async () => team.kwaku
    )
  }

  async function submitList(team: Team, now = NOW) {
    await world.tickAll(team, team.kwaku, "03D")
    await signFor(team, "03D")
    await world.submit(team, team.kwaku, now, "03D")
  }

  const approveList = (team: Team, now = NOW) =>
    world.approve(team, team.lecturer, { workbook: "03D", now })

  // The line with the sheet's own machines.
  const approvedLine = world.once(async () => {
    const team = await openLine()

    await fillList(team)
    await submitList(team)
    await approveList(team)

    return team
  })

  async function reopenList(team: Team) {
    await world.ask(team, team.kwaku, {
      workbook: "03D",
      screens: [EQUIPMENT_SCHEDULE],
      now: minutes(1),
    })
    await world.reopen(team, team.lecturer, minutes(2))
  }

  // One cell of the machine with this place in the list, EQ-01 being 0.
  const editMachine = (team: Team, place: number, cell: JsonObject) =>
    world.edit(team, team.kwaku, EQUIPMENT_SCHEDULE, (payload) =>
      withCell(payload, EQUIPMENT, place, cell)
    )

  // One cell of the datasheet that names this machine.
  const editDatasheet = (team: Team, machine: string, cell: JsonObject) =>
    world.edit(team, team.kwaku, EQUIPMENT_DATASHEETS, (payload) =>
      withCell(
        payload,
        DATASHEETS,
        tableOf(payload, DATASHEETS).findIndex(
          (row) => row[MACHINE] === machine
        ),
        cell
      )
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
    signFor,
    setSiteSupplyLimits,
    fillList,
    submitList,
    approveList,
    approvedLine,
    reopenList,
    editMachine,
    editDatasheet,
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
