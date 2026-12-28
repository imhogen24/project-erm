import { addComment } from "@imhogen/engine/comments/comments"
import type { JsonObject } from "@imhogen/engine/db/schema"
import { and, eq } from "drizzle-orm"

import {
  files,
  personProjectRoles,
  phaseSubmissions,
  portfolios,
  projectPhases,
  projects,
  toolRecords,
} from "@/db/schema"
import type { PhaseState } from "@/db/project-lists"
import type { Workbook } from "@/db/workbook-list"
import { routes } from "@/lib/project-routes"
import { DESIGN_BRIEF } from "@/lib/tool-id"
import { approvePhase } from "@/server/phases/decide-phase"
import type { Team } from "@/server/phases/testing"
import { createMarkWorld } from "@/server/phases/testing-marks"
import { submitThesis } from "@/server/phases/testing-thesis"
import { NOW } from "@/server/projects/testing"
import { addStaff } from "@/server/staff/staff"
import { unlockCleanCopy } from "@/server/workspaces/clean-copy"

export const FINISHED_AT = new Date("2027-04-24T10:00:00Z")

export const SECRETS = {
  // What a public page never says.
  reason: "SECRET-REASON the drum failed twice",
  why: "SECRET-WHY the weld cracked",
  comment: "SECRET-COMMENT",
}

export type FinishedTeam = Team & {
  observer: string
  mentor: string
  outsider: string
  // IMHOGEN's, with no role on the project.
  staff: string
  // What the team drew: P1.1's context diagram, and a chapter's cover.
  diagram: { scene: string; image: string }
  cover: { scene: string; image: string }
}

// Projects of the portfolio's tests: Kwaku leads (PL), Esi is DE, Abena AN, and the
// lecturer supervises. Everything but the last phase is approved, which waits for it.
export function createPortfolioWorld() {
  const world = createMarkWorld()
  const { database, ctx } = world
  let copies = 0

  // The two files of a canvas, read from the app's own sample pictures.
  async function draw(projectId: string | null, by: string) {
    copies += 1

    const add = async (ending: "json" | "png", contentType: string) => {
      const [file] = await database
        .insert(files)
        .values({
          storage: "seed",
          key: `system-boundary--t${copies}${Date.now()}.${ending}`,
          name: `system-boundary.${ending}`,
          size: 1,
          contentType,
          uploadedBy: by,
          projectId,
        })
        .returning({ id: files.id })

      return file!.id
    }

    return {
      scene: await add("json", "application/json"),
      image: await add("png", "image/png"),
    }
  }

  const asDrawing = ({ scene, image }: { scene: string; image: string }) => ({
    scene: `file:${scene}`,
    image: `file:${image}`,
  })

  async function write(projectId: string, toolId: string, values: JsonObject) {
    const at = and(
      eq(toolRecords.projectId, projectId),
      eq(toolRecords.toolId, toolId)
    )

    const [record] = await database.select().from(toolRecords).where(at)

    await database
      .update(toolRecords)
      .set({ payload: { ...record!.payload, ...values } })
      .where(at)
  }

  // The last phase in review. `thesisOnly` was approved with such a pass.
  async function almostFinished({
    thesisOnly,
  }: { thesisOnly?: Workbook } = {}): Promise<
    FinishedTeam & { submissionId: string }
  > {
    const team = await world.begin()

    const observer = await world.addPerson("Ama Observer", "obs@x.example")
    const mentor = await world.addPerson("Kofi Mentor", "mentor@x.example")
    const outsider = await world.addPerson("Yaw Outsider", "out@x.example")

    const staff = await world.addPerson(
      "Efe Staff",
      "staff.portfolio@x.example"
    )

    await addStaff(database, "staff.portfolio@x.example")
    await database.insert(personProjectRoles).values([
      { projectId: team.id, personId: observer, role: "Observer" },
      { projectId: team.id, personId: mentor, role: "Mentor" },
    ])

    const { phases } = routes["AC-PD"]
    const last = phases.at(-1)!.workbook

    for (const { workbook } of phases.slice(1)) {
      const state: PhaseState = workbook === last ? "in_review" : "approved"

      const now = { state, approvedAt: state === "approved" ? NOW : null }

      await database
        .insert(projectPhases)
        .values({ ...now, projectId: team.id, workbook, openedAt: NOW })
        .onConflictDoUpdate({
          target: [projectPhases.projectId, projectPhases.workbook],
          set: now,
        })
    }

    if (thesisOnly) {
      await database.insert(phaseSubmissions).values({
        projectId: team.id,
        workbook: thesisOnly,
        submittedBy: team.kwaku,
        submittedAt: NOW,
        checkResults: [],
        limitValues: {},
        decision: "approved",
        decidedBy: team.lecturer,
        decidedAt: NOW,
        result: "tests_failed",
        resultFound: {
          found: SECRETS.why,
          screen: { toolId: "02F-P6.3", name: "P6.3 Tests" },
        },
        isThesisOnly: true,
        asksThesisOnly: true,
        thesisOnlyReason: SECRETS.reason,
        failedTests: [
          {
            id: "TST-01",
            name: "SECRET-TEST guard stops",
            kind: "Performance",
            needed: "1 s",
            found: "9 s",
            screen: { toolId: "02F-P6.3", name: "P6.3 Tests" },
            why: SECRETS.why,
            next: "Weld again",
          },
        ],
      })
    }

    const [submission] = await database
      .insert(phaseSubmissions)
      .values({
        projectId: team.id,
        workbook: last,
        submittedBy: team.kwaku,
        submittedAt: NOW,
        checkResults: [],
        limitValues: {},
      })
      .returning()

    await submitThesis(database, {
      projectId: team.id,
      track: "AC-PD",
      workbook: last,
      by: team.kwaku,
      at: NOW,
    })

    const diagram = await draw(team.id, team.kwaku)
    const cover = await draw(team.id, team.kwaku)

    await write(team.id, DESIGN_BRIEF, { contextDiagram: asDrawing(diagram) })

    // While it may still be written: a finished project takes no comments.
    const [brief] = await database
      .select({ id: toolRecords.id })
      .from(toolRecords)
      .where(
        and(
          eq(toolRecords.projectId, team.id),
          eq(toolRecords.toolId, DESIGN_BRIEF)
        )
      )

    await addComment({
      ctx: ctx(team.lecturer),
      input: { recordId: brief!.id, body: SECRETS.comment },
    })

    return {
      ...team,
      observer,
      mentor,
      outsider,
      staff,
      diagram,
      cover,
      submissionId: submission!.id,
    }
  }

  const approveLast = (team: {
    id: string
    lecturer: string
    submissionId: string
  }) =>
    approvePhase({
      ctx: ctx(team.lecturer),
      input: {
        projectId: team.id,
        workbook: "02G",
        submissionId: team.submissionId,
      },
      now: FINISHED_AT,
    })

  // The phases in `skipped` were left out by the pass. A product design project skips
  // none, and its final approval needs all six, so they are marked after it.
  async function finished({
    skipped = [],
    ...how
  }: Parameters<typeof almostFinished>[0] & {
    skipped?: readonly Workbook[]
  } = {}): Promise<FinishedTeam> {
    const team = await almostFinished(how)

    // Its closing fee is settled.
    await database.transaction((transaction) =>
      unlockCleanCopy(transaction, team.id)
    )
    await approveLast(team)

    for (const workbook of skipped) {
      await database
        .update(projectPhases)
        .set({ state: "skipped", approvedAt: null })
        .where(
          and(
            eq(projectPhases.projectId, team.id),
            eq(projectPhases.workbook, workbook)
          )
        )
    }
    // After the approval, whose review was of the chapters without it.

    await write(team.id, "02G-CH-01", { cover: asDrawing(team.cover) })

    return team
  }

  const portfolioOf = async (projectId: string) => {
    const rows = await database
      .select()
      .from(portfolios)
      .where(eq(portfolios.projectId, projectId))

    return rows[0]
  }

  const statusOf = async (projectId: string) =>
    (
      await database
        .select({ status: projects.status })
        .from(projects)
        .where(eq(projects.id, projectId))
    )[0]!.status

  return {
    ...world,
    draw,
    asDrawing,
    write,
    almostFinished,
    approveLast,
    finished,
    portfolioOf,
    statusOf,
  }
}
