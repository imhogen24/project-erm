import { getApp, isClientRole } from "@imhogen/engine/app-definition"
import { readsAsClient } from "@imhogen/engine/records/shown-fields"
import { afterAll, beforeEach, describe, expect, it } from "vitest"

import {
  people,
  personCompanyRoles,
  personProjectRoles,
  projects,
  roles,
} from "@/db/schema"
import { createTestDatabase, resetTestData } from "@/db/testing"
import { workbooks } from "@/db/workbook-list"

const database = createTestDatabase()

beforeEach(async () => {
  await resetTestData(database)
})

afterAll(async () => {
  await database.pool.end()
})

async function valuesOf(type: "role" | "service_track" | "notification_kind") {
  const { rows } = await database.pool.query<{ value: string }>(
    `SELECT unnest(enum_range(NULL::${type}))::text AS value`
  )

  return rows.map((row) => row.value)
}

describe("Academy's lists", () => {
  it("are in the database as the issue lists them", async () => {
    expect(await valuesOf("role")).toEqual([
      "PL",
      "DE",
      "AN",
      "CA",
      "TE",
      "SUP",
      "CoSupervisor",
      "Observer",
      "Mentor",
      "IMHOGEN",
      "Finance",
    ])
    expect(await valuesOf("service_track")).toEqual([
      "AC-PD",
      "AC-PR-A",
      "AC-PR-B",
      "AC-RD",
    ])
    expect(await valuesOf("notification_kind")).toEqual([
      "added_to_workspace",
      "supervisor_to_confirm",
      "supervisor_reminder",
      "supervisor_decided",
      "added_as_contact",
      "project_invited",
      "added_to_project",
      "invitation_answered",
      "calendar_proposed",
      "calendar_sent_back",
      "calendar_agreed",
      "meeting",
      "project_ready",
      "roles_changed",
      "supervision_ended",
      "route_changed",
      "leader_changed",
      "project_closed",
      "project_completed",
      "portfolio_ready",
      "portfolio_shared",
      "portfolio_private",
      "closing_fee_asked",
      "closing_fee_paid",
      "closing_fee_refunded",
      "plan_started",
      "plan_ending",
      "plan_ended",
      "plan_refunded",
      "refund_failed",
      "phase_submitted",
      "phase_sent_back",
      "phase_approved",
      "phase_change_requested",
      "phase_change_approved",
      "phase_change_rejected",
      "phase_approved_again",
      "phase_put_back",
      "results_ready",
      "machine_finished",
      "phase_marked",
      "phase_mark_answered",
      "phase_mark_asked_again",
      "phase_mark_agreed",
      "chapter_handed_over",
      "chapter_approved",
      "chapter_revisions",
      "feedback_logged",
      "feedback_answered",
      "feedback_asked_again",
      "feedback_closed",
      "test_plan_waiting",
      "test_plan_approved",
      "test_plan_changes",
      "limit_changed",
      "review_minutes_changed",
      "supervisor_replaced",
      "supervisor_declined",
      "replacement_asked",
      "supervisor_asked_to_stop",
      "replacement_refused",
      "phase_reminder",
      "supervisor_silent",
      "replacement_reminder",
      "replacement_moved",
      "invitation_reminder",
      "replacement_unanswered",
      "minutes_to_approve",
      "minutes_tasks",
      "minutes_final",
      "minutes_approved",
      "minutes_corrected",
      "email_sent",
      "quote_published",
      "commented",
      "comment_replied",
      "mentioned",
    ])
  })

  it("name 24 workbooks, each once", () => {
    expect(new Set(workbooks).size).toBe(24)
  })
})

describe("who does what in Academy", () => {
  it("has the supervisor decide changes, the lead set the status and IMHOGEN run the app", () => {
    expect(getApp().access).toMatchObject({
      changeDeciders: ["SUP"],
      statusSetter: "PL",
      admin: "IMHOGEN",
      everyProjectRoles: [],
    })
  })
})

describe("Academy has no outside client", () => {
  it("treats no role as a client", () => {
    expect(roles.filter(isClientRole)).toEqual([])
  })

  it("reads a project as its team for whoever is on it", async () => {
    const [project] = await database
      .insert(projects)
      .values({ name: "Peeler", requestId: "peeler", serviceTrack: "AC-PD" })
      .returning()

    for (const role of roles) {
      const [person] = await database
        .insert(people)
        .values({ name: role, email: `${role.toLowerCase()}@example.com` })
        .returning()

      await database
        .insert(personProjectRoles)
        .values({ personId: person!.id, projectId: project!.id, role })

      expect(await readsAsClient(database, person!.id, project!.id)).toBe(false)
    }
  })

  it("lets a role be held company-wide", async () => {
    const [person] = await database
      .insert(people)
      .values({ name: "Kofi", email: "kofi@example.com" })
      .returning()

    await expect(
      database
        .insert(personCompanyRoles)
        .values({ personId: person!.id, role: "IMHOGEN" })
    ).resolves.toBeDefined()
  })
})
