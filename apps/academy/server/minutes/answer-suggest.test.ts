import {
  afterAll,
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest"

import { suggestionsPath } from "@/lib/minutes/suggestions"
import type { Team } from "@/server/phases/testing"

import { answerAccept, answerReject } from "./answer-decision"
import { answerSuggest } from "./answer-suggest"
import { createSuggestionWorld } from "./testing-suggestions"

vi.setConfig({ testTimeout: 40_000 })

const world = createSuggestionWorld()

const { database, ctx, draft, readOne } = world

const OWN = "http://localhost:3001"

const ONLY_STUDENTS = "Only a student on the project can do this."

let team: Team

let id: string

beforeEach(async () => {
  vi.stubEnv("BETTER_AUTH_URL", OWN)
  team = await world.setUp()
  await world.onPlan(team, "studio_ai")
  id = await draft(team)
})

afterEach(() => vi.unstubAllEnvs())

afterAll(async () => {
  await database.pool.end()
})

const askedWho = vi.fn()

// What the dialog sends, on the practice helper, which answers without a key.
async function post(
  actor: string,
  {
    transcript = "Task: Clean the drum",
    headers = {},
    body,
  }: {
    transcript?: string
    headers?: Record<string, string>
    body?: string
  } = {}
) {
  const response = await answerSuggest(
    new Request(`${OWN}${suggestionsPath(id)}`, {
      method: "POST",
      headers: { origin: OWN, "content-type": "application/json", ...headers },
      body:
        body ??
        JSON.stringify({
          projectId: team.id,
          expectedSavedAt: (await world.savedAtOfDraft(team, id)).toISOString(),
          transcript,
        }),
    }),
    {
      minutesId: id,
      ctx: () => {
        askedWho()

        return Promise.resolve(ctx(actor))
      },
    }
  )

  return { status: response.status, answer: await response.json() }
}

describe("the route", () => {
  it("makes a suggestion of a line, once, also after it was rejected", async () => {
    expect(await post(team.kwaku)).toEqual({
      status: 200,
      answer: { status: "done", count: 1 },
    })

    const { suggestions } = await readOne(team, team.kwaku, id)

    expect(suggestions).toMatchObject([
      { title: "New task", quote: "Task: Clean the drum" },
    ])
    expect((await post(team.kwaku)).answer).toEqual({
      status: "done",
      count: 0,
    })

    await expect(
      answerReject(ctx(team.kwaku), {
        projectId: team.id,
        minutesId: id,
        suggestionId: suggestions[0]!.id,
      })
    ).resolves.toEqual({ status: "saved" })
    expect((await post(team.kwaku)).answer).toMatchObject({ count: 0 })
  })

  it.each([
    ["from another website", { origin: "https://evil.example" }],
    ["from a page with no address", { origin: "null" }],
    ["sent as a form", { "content-type": "text/plain" }],
  ])(
    "refuses what is %s, before anybody is asked for",
    async (_name, headers) => {
      askedWho.mockClear()
      expect((await post(team.kwaku, { headers })).status).toBe(403)
      expect(askedWho).not.toHaveBeenCalled()
      expect(await world.requestsOf(team)).toEqual([])
    }
  )

  it.each(["", "[]", '{"projectId":1}'])(
    "refuses the body %j",
    async (body) => {
      expect(await post(team.kwaku, { body })).toMatchObject({
        status: 400,
        answer: { status: "refused" },
      })
    }
  )

  it("says under the field that a transcript is too long", async () => {
    expect(await post(team.kwaku, { transcript: "a".repeat(100_001) })).toEqual(
      {
        status: 400,
        answer: {
          status: "refused",
          message: "The transcript is longer than 100,000 characters.",
          field: "transcript",
        },
      }
    )
  })

  it("refuses with production settings and no key", async () => {
    vi.stubEnv("NODE_ENV", "production")
    vi.stubEnv("ANTHROPIC_API_KEY", "")
    expect(await post(team.kwaku)).toEqual({
      status: 409,
      answer: {
        status: "refused",
        message: "AI suggestions are not available right now.",
      },
    })
    expect((await readOne(team, team.kwaku, id)).maySuggest).toBe(false)
  })

  it.each(["academy_free", "capstone_pro"] as const)(
    "refuses on %s",
    async (plan) => {
      await world.onPlan(team, plan)
      expect(await post(team.kwaku)).toMatchObject({
        status: 403,
        answer: {
          message: expect.stringContaining(
            "does not include AI suggestions from minutes."
          ),
        },
      })
    }
  )
})

describe("somebody who is no student of the project", () => {
  it("is refused by the route and by both actions", async () => {
    await post(team.kwaku)

    const [waiting] = (await readOne(team, team.kwaku, id)).suggestions
    const observer = await world.joinAs(team, "Ama Observer", "Observer")

    for (const [actor, status, message] of [
      [team.lecturer, 403, ONLY_STUDENTS],
      [observer, 403, ONLY_STUDENTS],
      [team.akua, 404, "Page not found"],
    ] as const) {
      const refused = { status: "refused", message }

      const one = {
        projectId: team.id,
        minutesId: id,
        suggestionId: waiting!.id,
      }

      expect(await post(actor)).toMatchObject({ status, answer: refused })
      expect(await answerReject(ctx(actor), one)).toEqual(refused)
      expect(
        await answerAccept(ctx(actor), {
          ...one,
          expectedSavedAt: (await readOne(team, team.kwaku, id)).savedAt,
        })
      ).toEqual(refused)
    }

    expect(await world.storedOf(id, waiting!.id)).toMatchObject({
      state: "pending",
    })
  })
})
