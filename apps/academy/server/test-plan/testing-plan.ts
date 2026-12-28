import { withGivenIds } from "@imhogen/engine/records/kept-ids"
import { and, eq, isNull } from "drizzle-orm"

import {
  auditLog,
  notifications,
  personProfiles,
  personProjectRoles,
  supervisorRequests,
  testPlanReviews,
  toolRecords,
  type JsonObject,
  type NotificationKind,
  type Role,
} from "@/db/schema"
import { tableOf } from "@/lib/gate"
import { DOE_PLAN, RESEARCH_AIMS } from "@/lib/tool-id"
import { sampleDoePlan } from "@/scripts/db/seed-experiments"
import { sampleInquiry } from "@/scripts/db/seed-inquiry"
import type { Team } from "@/server/phases/testing"
import { at } from "@/server/phases/testing-marks"
import { createResearchWorld, FEASIBLE } from "@/server/phases/testing-research"
import { EFUA } from "@/server/projects/testing"
import { replaceSupervisor } from "@/server/supervisors/replace-supervisor"
import { typed } from "@/server/supervisors/testing"

import { planHashOf } from "./plan-content"
import { readTestPlan } from "./read-plan"
import {
  approvePlan,
  askForPlanApproval,
  askForPlanChanges,
} from "./review-plan"

export const CHANGE = "Add a run at 45 kg."

// The projects of the tests about a test plan: research whose fifth phase was approved,
// with the sample plan saved in its sixth.
export function createPlanWorld() {
  const world = createResearchWorld()
  const { database, ctx } = world

  let team: Team

  const open = world.once(async () => {
    team = await world.begin()
    await world.submitP5(FEASIBLE)
    await world.approveAt(2)
    await database.insert(toolRecords).values({
      projectId: team.id,
      toolId: RESEARCH_AIMS,
      state: "locked",
      payload: withGivenIds(RESEARCH_AIMS, undefined, sampleInquiry),
    })
    await world.save(team, team.kwaku, DOE_PLAN, sampleDoePlan)
    await world.quiet()

    return team
  })

  async function begin(): Promise<Team> {
    // The world of the phases keeps its own team, which `begin` sets again.
    team = await open()

    return team
  }

  // The same with no phase that went through the app, so its route may still change.
  async function beginEarly(): Promise<Team> {
    team = await world.begin()
    await world.putPhase("04E", "approved", 1)
    await world.putPhase("04F", "open", 2)

    return team
  }

  const box = (actor = team.kwaku) =>
    readTestPlan({ ctx: ctx(actor), input: { projectId: team.id } })

  const stands = async () => (await box()).state

  const checkOf = async (id: "CHK-01" | "CHK-02") => {
    const { checks } = await world.view(team, team.kwaku, "04F")
    const { found, problem } = checks.find((check) => check.id === id)!

    return [found, problem]
  }

  const editPlan = (change: (payload: JsonObject) => JsonObject) =>
    world.edit(team, team.kwaku, DOE_PLAN, change)

  // The target of EXP-01, 12 in the sample.
  const target = (value: number) =>
    editPlan((payload) => ({
      ...payload,
      hypotheses: tableOf(payload, "hypotheses").map((row, index) =>
        index === 0 ? { ...row, target: value } : row
      ),
    }))

  const ask = (actor = team.kwaku, now = at(10)) =>
    askForPlanApproval({
      ctx: ctx(actor),
      input: { projectId: team.id },
      now,
    })

  type Deciding = { actor?: string; hash?: string; now?: Date }

  // As the page that is open would send it. Read past every right, so that what refuses
  // a person is the change itself.
  async function seen(hash?: string) {
    const plan = (await world.records(team)).find(
      ({ toolId }) => toolId === DOE_PLAN
    )

    return { projectId: team.id, hash: hash ?? planHashOf(plan?.payload) ?? "" }
  }

  const approveIt = async ({ actor, hash, now = at(11) }: Deciding = {}) =>
    approvePlan({
      ctx: ctx(actor ?? team.lecturer),
      input: await seen(hash),
      now,
    })

  const askChanges = async ({
    actor,
    hash,
    now = at(12),
    reason = CHANGE,
  }: Deciding & { reason?: string } = {}) =>
    askForPlanChanges({
      ctx: ctx(actor ?? team.lecturer),
      input: { ...(await seen(hash)), reason },
      now,
    })

  const reviews = () =>
    database
      .select()
      .from(testPlanReviews)
      .where(eq(testPlanReviews.projectId, team.id))
      .orderBy(testPlanReviews.number)

  const unread = (kind: NotificationKind) =>
    database
      .select({
        personId: notifications.personId,
        title: notifications.title,
        text: notifications.text,
        path: notifications.path,
      })
      .from(notifications)
      .where(and(eq(notifications.kind, kind), isNull(notifications.readAt)))
      .orderBy(notifications.title, notifications.personId)

  const audited = async () =>
    (
      await database
        .select({ old: auditLog.oldValue, now: auditLog.newValue })
        .from(auditLog)
        .where(
          and(
            eq(auditLog.projectId, team.id),
            eq(auditLog.field, "test_plan.04F")
          )
        )
        .orderBy(auditLog.createdAt)
    ).map(({ old, now }) => [old, now])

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

  // Dr. Quaye takes over, chosen by the contact, and accepts.
  async function replaceLecturer(now = at(20)): Promise<string> {
    const efua = await world.addPerson(EFUA.name, EFUA.email, "lecturer")

    const present = (await world.requestsOf(team.id)).find(
      ({ status }) => status === "confirmed"
    )!

    await replaceSupervisor({
      ctx: ctx(team.ama),
      input: {
        projectId: team.id,
        seen: { requestId: present.id, replacementId: undefined },
        form: typed(EFUA),
      },
      now,
    })
    await world.accept(team.id, efua, now)

    return efua
  }

  // The ways in which the supervisor may no longer decide.
  const noLonger = {
    "is not confirmed": () =>
      database
        .update(supervisorRequests)
        .set({ status: "refused", reason: "Not a lecturer" })
        .where(eq(supervisorRequests.projectId, team.id)),
    "became a student": () =>
      database
        .update(personProfiles)
        .set({ persona: "student" })
        .where(eq(personProfiles.personId, team.lecturer)),
    "is a student on the team too": () =>
      database.insert(personProjectRoles).values({
        personId: team.lecturer,
        projectId: team.id,
        role: "TE",
      }),
  }

  return {
    ...world,
    begin,
    beginEarly,
    box,
    stands,
    checkOf,
    editPlan,
    target,
    ask,
    approveIt,
    askChanges,
    reviews,
    unread,
    audited,
    addPersonAs,
    replaceLecturer,
    noLonger,
  }
}
