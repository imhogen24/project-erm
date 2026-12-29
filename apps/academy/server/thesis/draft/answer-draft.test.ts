import { asc } from "drizzle-orm"
import {
  afterAll,
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest"

import "@/lib/tools"

import { aiSuggestions } from "@/db/schema"
import { decide } from "@/server/ai/suggestions"
import type { Team } from "@/server/phases/testing"

import { answerDraft } from "./answer-draft"
import { createDraftWorld } from "./testing-draft"

vi.setConfig({ testTimeout: 60_000, hookTimeout: 60_000 })

const world = createDraftWorld()

const { database, ctx } = world

const OWN = "http://localhost:3001"

const OFF = "AI drafts are not available right now."

const CONCLUSIONS = "02G-CH-09"

let team: Team

beforeEach(async () => {
  vi.stubEnv("BETTER_AUTH_URL", OWN)
  vi.stubEnv("ANTHROPIC_API_KEY", "")
  team = await world.begin()
})

afterEach(() => vi.unstubAllEnvs())

afterAll(async () => {
  await database.pool.end()
})

const askedWho = vi.fn()

// On the practice helper, which answers without a key.
async function post(
  actor: string,
  toolId = CONCLUSIONS,
  headers: Record<string, string> = {}
) {
  const response = await answerDraft(
    new Request(`${OWN}/api/projects/${team.id}/chapters/${toolId}/draft`, {
      method: "POST",
      headers: { origin: OWN, "content-type": "application/json", ...headers },
      body: "{}",
    }),
    {
      input: { projectId: team.id, toolId },
      ctx: () => {
        askedWho()

        return Promise.resolve(ctx(actor))
      },
    }
  )

  return { status: response.status, answer: await response.json() }
}

const refused = (status: number, message: string) => ({
  status,
  answer: { status: "refused", message },
})

describe("the practice helper", () => {
  it("drafts two sections for the conclusions, and nothing again once both were rejected", async () => {
    expect(await world.recordOf(team, CONCLUSIONS)).toBeUndefined()
    expect(await post(team.kwaku)).toEqual({
      status: 200,
      answer: { status: "done", count: 2 },
    })

    const stored = await world.storedOn(team, CONCLUSIONS)

    expect(stored).toMatchObject([
      {
        state: "pending",
        cells: {
          heading: "Practice: Problem definition & design objectives",
          text: expect.stringMatching(
            /^Problem Statement: .* \(P1\.1 Problem Statement\)$/
          ),
          approved: "02A-P1.1:problemStatement",
        },
      },
      {
        state: "pending",
        cells: { heading: "Practice: Stakeholder analysis" },
      },
    ])

    // Both wait.
    expect((await post(team.kwaku)).answer).toMatchObject({ count: 0 })

    await database.transaction(async (transaction) => {
      for (const { id } of stored) {
        await decide(
          transaction,
          { id, by: team.kwaku, now: new Date() },
          { state: "rejected" }
        )
      }
    })
    expect((await post(team.kwaku)).answer).toMatchObject({ count: 0 })
    expect(await world.storedOn(team, CONCLUSIONS)).toHaveLength(2)
  })

  it("takes a chapter's own parts before those that only come along", async () => {
    expect((await post(team.kwaku, "02G-CH-08")).answer).toMatchObject({
      count: 2,
    })

    const stored = await database
      .select()
      .from(aiSuggestions)
      .orderBy(asc(aiSuggestions.place))

    expect(stored.map(({ cells }) => cells.approved)).toEqual([
      expect.stringMatching(/^02F-/),
      expect.stringMatching(/^02F-/),
    ])
  })
})

describe("the route refuses", () => {
  it("somebody who is no student of the project", async () => {
    const observer = await world.addPersonAs(team, "Observer")

    for (const [actor, status, message] of [
      [team.lecturer, 403, "Only a student on the project can do this."],
      [observer, 403, "Only a student on the project can do this."],
      [team.akua, 404, "Page not found"],
    ] as const) {
      expect(await post(actor)).toEqual(refused(status, message))
    }

    expect(await world.requestsOf(team)).toEqual([])
  })

  it.each(["academy_free", "capstone_pro"] as const)(
    "a team on %s",
    async (plan) => {
      await world.setWorkspace(team.workspace, { plan })
      expect(await post(team.kwaku)).toEqual(
        refused(403, expect.stringContaining("does not include AI helpers"))
      )
    }
  )

  it.each(["in_review", "approved"] as const)(
    "a last phase that is %s",
    async (state) => {
      await world.putPhase(team, "02G", state)
      expect(await post(team.kwaku)).toEqual(refused(409, expect.any(String)))
      expect(await world.requestsOf(team)).toEqual([])
    }
  )

  it.each([
    ["the title sheet", "02G-CH-01"],
    ["the appendix", "02G-CH-10"],
    ["a chapter of another route", "04H-CH-02"],
    ["a screen that is no chapter", "02G-P7.1"],
    ["no screen at all", "nothing"],
  ])("%s, which has no draft", async (_name, toolId) => {
    expect(await post(team.kwaku, toolId)).toEqual(refused(409, OFF))
  })

  it("a chapter that is left out, as a page that is not there", async () => {
    team = await world.begin("AC-PR-A")
    // About P3 alone, which this route has not.
    expect(await post(team.kwaku, "03H-CH-03")).toEqual(
      refused(404, "Page not found")
    )
  })

  it("everything with production settings and no key", async () => {
    vi.stubEnv("NODE_ENV", "production")
    vi.stubEnv("ANTHROPIC_API_KEY", "")
    expect(await post(team.kwaku)).toEqual(refused(409, OFF))
  })

  it.each([
    ["from another website", { origin: "https://evil.example" }],
    ["sent as a form", { "content-type": "text/plain" }],
  ])("what is %s, before anybody is asked for", async (_name, headers) => {
    askedWho.mockClear()
    expect((await post(team.kwaku, CONCLUSIONS, headers)).status).toBe(403)
    expect(askedWho).not.toHaveBeenCalled()
  })
})
