import { afterAll, beforeEach, describe, expect, it, vi } from "vitest"

import type { Team } from "@/server/phases/testing"

import { createFinalWorld } from "./testing-final"

vi.setConfig({ testTimeout: 40_000 })

// The rules of 0019_final_minutes.sql, asked past the app.
const world = createFinalWorld()

const { database } = world

let team: Team

let id: string

beforeEach(async () => {
  team = await world.setUp()
  id = await world.completeDraft(team, {
    form: "MIN_SUPERVISOR_DEFENSE",
    decisions: [{ decision: "Keep it", why: "It fits" }],
    tasks: [world.task(team.esi)],
  })
})

afterAll(async () => {
  await database.pool.end()
})

const run = (text: string) =>
  database.pool.query(text.replaceAll(":id", `'${id}'`))

const TEXT = "the text of final minutes cannot be changed"

const ROWS = "of final minutes cannot be added, changed or deleted"

describe("final minutes", () => {
  beforeEach(async () => {
    await world.finalize(team, team.kwaku, id)
    await world.correct(team, team.kwaku, id)
  })

  it.each([
    ["UPDATE meeting_minutes SET title = 'Other' WHERE id = :id", TEXT],
    ["UPDATE meeting_minutes SET answers = '{}' WHERE id = :id", TEXT],
    ["UPDATE meeting_minutes SET person_names = '{}' WHERE id = :id", TEXT],
    ["UPDATE meeting_minutes SET finalized_at = now() WHERE id = :id", TEXT],
    [
      "UPDATE meeting_minutes SET state = 'draft', finalized_at = NULL, finalized_by = NULL WHERE id = :id",
      TEXT,
    ],
    [
      "DELETE FROM meeting_minutes WHERE id = :id",
      "final minutes cannot be deleted",
    ],
    [
      "UPDATE meeting_minutes_attendees SET name = 'Other' WHERE minutes_id = :id",
      ROWS,
    ],
    ["DELETE FROM meeting_minutes_attendees WHERE minutes_id = :id", ROWS],
    [
      "INSERT INTO meeting_minutes_attendees (minutes_id, place, name, role, notes) VALUES (:id, 99, 'Late', 'Guest', '')",
      ROWS,
    ],
    [
      "UPDATE meeting_minutes_items SET statement = 'Other' WHERE minutes_id = :id",
      ROWS,
    ],
    [
      "UPDATE meeting_minutes_items SET person_id = NULL WHERE minutes_id = :id AND kind = 'task'",
      ROWS,
    ],
    [
      "UPDATE meeting_minutes_items SET status = 'Open' WHERE minutes_id = :id AND kind = 'decision'",
      ROWS,
    ],
    ["DELETE FROM meeting_minutes_items WHERE minutes_id = :id", ROWS],
    [
      "UPDATE meeting_minutes_corrections SET text = 'Other' WHERE minutes_id = :id",
      "cannot be changed or deleted",
    ],
    [
      "DELETE FROM meeting_minutes_corrections WHERE minutes_id = :id",
      "cannot be changed or deleted",
    ],
  ])("refuse %s", async (change, message) => {
    await expect(run(change)).rejects.toThrow(message)
  })

  it("let a status and a sign-off change, the sign-off until they are approved", async () => {
    const signed = (value: string) =>
      run(
        `UPDATE meeting_minutes SET sign_offs = '{"DEF-01":{"value":"${value}"}}' WHERE id = :id`
      )

    const resolve = () =>
      run(
        "UPDATE meeting_minutes_items SET status = 'In progress' WHERE minutes_id = :id AND kind = 'task'"
      )

    await signed("Approved")
    await resolve()
    await world.approveOne(team, team.lecturer, id)
    await resolve()
    await expect(signed("Pending")).rejects.toThrow(
      "approved minutes cannot be changed"
    )
    await expect(
      run("UPDATE meeting_minutes SET title = 'Other' WHERE id = :id")
    ).rejects.toThrow("approved minutes cannot be changed")
  })
})

describe("a sign-off of final minutes", () => {
  it("is never taken off, though another can be added and it can change", async () => {
    await world.finalize(team, team.kwaku, id)

    const set = (signOffs: string) =>
      run(`UPDATE meeting_minutes SET sign_offs = '${signOffs}' WHERE id = :id`)

    const TAKEN_OFF = "a sign-off of final minutes cannot be taken off"

    await set('{"DEF-01":{"value":"Approved"}}')

    for (const without of [
      "{}",
      "null",
      '{"DEF-01":null}',
      '{"DEF-02":{"value":"Approved"}}',
    ]) {
      await expect(set(without), without).rejects.toThrow(TAKEN_OFF)
    }

    await set('{"DEF-01":{"value":"Pending"},"DEF-02":{"value":"Approved"}}')
  })
})

describe("a draft", () => {
  it("changes and goes, with its rows", async () => {
    await run("UPDATE meeting_minutes SET title = 'Other' WHERE id = :id")
    await run(
      "UPDATE meeting_minutes_items SET statement = 'Other' WHERE minutes_id = :id"
    )
    await run("DELETE FROM meeting_minutes WHERE id = :id")
    expect(
      (await run("SELECT 1 FROM meeting_minutes_items WHERE minutes_id = :id"))
        .rowCount
    ).toBe(0)
  })

  it("is not approved before it is final", async () => {
    await expect(
      run("UPDATE meeting_minutes SET state = 'approved' WHERE id = :id")
    ).rejects.toThrow("minutes are finalized before they are approved")
  })
})
