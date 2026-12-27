import type { JsonObject } from "@imhogen/engine/db/schema"
import { eq } from "drizzle-orm"

import { notifications, type NotificationKind } from "@/db/schema"
import type { PhaseState } from "@/db/project-lists"
import type { Workbook } from "@/db/workbook-list"
import { DESIGN_BRIEF } from "@/lib/tool-id"
import { NOW } from "@/server/projects/testing"

import { BRIEF, createReviewWorld, type Team } from "./testing"

export const at = (minutes: number) =>
  new Date(NOW.getTime() + minutes * 60_000)

export const DONE = "it was not refused"

// The sheet's objective, which says >=150 kg/hr.
export const was = String(BRIEF.primaryObjective)

export const objectiveOf = (rate: number) => was.replace(">=150", `>=${rate}`)

export const withRate = (rate: number): JsonObject => ({
  ...BRIEF,
  primaryObjective: objectiveOf(rate),
})

// The projects of the tests about marks: the first phase is approved, and a change to
// its objective marks the second one, whose TrfP & Operators uses it.
export function createMarkWorld() {
  const world = createReviewWorld()
  const { database } = world

  let team: Team

  const approved = world.once(async () => {
    const made = await world.setUp()

    await world.submitted(made)
    await world.approve(made, made.lecturer, { now: at(1) })

    return made
  })

  // A new project, which every function here is about.
  async function begin(): Promise<Team> {
    team = await approved()

    return team
  }

  async function save(toolId: string, values: JsonObject) {
    await world.save(team, team.kwaku, toolId, values)
  }

  // Takes the second phase as far as this, before the first one changes.
  async function secondPhase(state: PhaseState, now = 2) {
    await world.fillConcepts(team)

    if (state === "open") {
      return
    }

    await world.signAll(team, "02B")
    await world.submit(team, team.kwaku, at(now), "02B")

    if (state === "approved") {
      await world.approve(team, team.lecturer, {
        workbook: "02B",
        now: at(now),
      })
    }
  }

  // The first phase open for a change. Every step of one takes ten minutes.
  async function reopenFirst(now: number) {
    await world.ask(team, team.kwaku, { now: at(now) })
    await world.reopen(team, team.lecturer, at(now + 1))
  }

  async function changeFirst(
    edit: () => Promise<void> = () => save(DESIGN_BRIEF, withRate(180)),
    now = 10
  ) {
    await reopenFirst(now)
    await edit()
    await world.submitAgain(team, at(now + 2))
    await world.approve(team, team.lecturer, { now: at(now + 3) })
  }

  // The second phase approved, and marked since.
  async function marked() {
    await secondPhase("approved")
    await changeFirst()
  }

  const pageOf = (workbook: Workbook = "02B", actor = team.kwaku) =>
    world.view(team, actor, workbook)

  const statuses = async (workbook: Workbook = "02B") => {
    const { marks } = await pageOf(workbook)

    return [...marks.open, ...marks.closed].map(({ status }) => status)
  }

  const linesOf = async (kind: NotificationKind) =>
    database
      .select({
        personId: notifications.personId,
        title: notifications.title,
        text: notifications.text,
        path: notifications.path,
        isRead: notifications.readAt,
      })
      .from(notifications)
      .where(eq(notifications.kind, kind))

  const unread = async (kind: NotificationKind) =>
    (await linesOf(kind)).filter(({ isRead }) => isRead === null)

  const auditOf = async (action: string, field: string) =>
    (await world.auditLines(team.id)).filter(
      (line) => line.action === action && line.field === field
    )

  return {
    ...world,
    begin,
    save,
    secondPhase,
    reopenFirst,
    changeFirst,
    marked,
    pageOf,
    statuses,
    linesOf,
    unread,
    auditOf,
  }
}
