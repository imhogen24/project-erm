import type { JsonObject } from "@imhogen/engine/db/schema"
import { and, asc, eq } from "drizzle-orm"

import { aiRequests, aiSuggestions } from "@/db/schema"
import { tableOf } from "@/lib/gate"
import { textIn } from "@/lib/minutes/rows"
import { createFakeAi } from "@/server/ai/fake"
import type { Team } from "@/server/phases/testing"

import { acceptSuggestion, rejectSuggestion } from "./decide-suggestion"
import { suggestItems } from "./suggest-items"
import type { AiSuggested } from "./suggestion-schema"
import { createFinalWorld } from "./testing-final"

// One suggestion as the AI gives it, with nothing in it but what a test is about.
export const suggested = (
  change: Partial<AiSuggested> & Pick<AiSuggested, "quote">
): AiSuggested => ({
  table: "tasks",
  row: null,
  text: null,
  reason: null,
  record: null,
  person: null,
  date: null,
  priority: null,
  ...change,
})

export const TRANSCRIPT =
  "Ama will weigh the drum by 18 December. We go with the 2 mm punched sheet, because it is in stock. Order the bearing by Monday the 21st."

export const weigh = suggested({
  text: "Weigh the drum",
  person: "P2",
  date: "2026-12-18",
  quote: "Ama will weigh the drum by 18 December",
})

export const punched = suggested({
  table: "decisions",
  text: "Use 2 mm punched sheet",
  reason: "It is in stock",
  quote: "We go with the 2 mm punched sheet",
})

export const orderBy = suggested({
  row: "ACT-01",
  date: "2026-12-21",
  quote: "Order the bearing by Monday the 21st",
})

// The team of the minutes' tests on Studio AI, with a fake AI. P1 is Kwaku, who leads, and
// P2 is Esi.
export function createSuggestionWorld() {
  const world = createFinalWorld()
  const { database, ctx, startMinutes, write, readOne } = world
  const ai = createFakeAi()

  const onPlan = (
    team: Pick<Team, "workspace">,
    plan: "academy_free" | "capstone_pro" | "studio_ai"
  ) => world.setWorkspace(team.workspace, { plan })

  // The draft of the example: a meeting on 14 December 2026 with ACT-01.
  async function draft(team: Team, change: JsonObject = {}) {
    const id = await startMinutes(team, team.kwaku, {
      form: "MIN_TEAM_SYNC",
      date: "2026-12-14",
      title: "Weekly huddle",
    })

    await write(team, team.kwaku, id, {
      tasks: [
        {
          action: "Order the drum bearing",
          assignee: team.kwaku,
          priority: "High",
          status: "Open",
        },
      ],
      ...change,
    })

    return id
  }

  const at = ({ id }: Pick<Team, "id">, minutesId: string) => ({
    projectId: id,
    minutesId,
  })

  const savedAt = async (team: Team, minutesId: string) =>
    new Date((await readOne(team, team.kwaku, minutesId)).savedAt)

  const ask = async (
    team: Team,
    actor: string,
    minutesId: string,
    {
      transcript = TRANSCRIPT,
      expectedSavedAt,
      now,
    }: { transcript?: string; expectedSavedAt?: Date; now?: Date } = {}
  ) =>
    suggestItems({
      ctx: ctx(actor),
      input: {
        ...at(team, minutesId),
        transcript,
        expectedSavedAt: expectedSavedAt ?? (await savedAt(team, minutesId)),
      },
      provider: ai.provider,
      now,
    })

  // Asks with that answer, and gives back what waits then.
  async function propose(
    team: Team,
    minutesId: string,
    ...suggestions: AiSuggested[]
  ) {
    ai.answers({ suggestions })
    await ask(team, team.kwaku, minutesId)

    return (await readOne(team, team.kwaku, minutesId)).suggestions
  }

  const accept = async (
    team: Team,
    actor: string,
    minutesId: string,
    suggestionId: string,
    expectedSavedAt?: Date
  ) =>
    acceptSuggestion({
      ctx: ctx(actor),
      input: {
        ...at(team, minutesId),
        suggestionId,
        expectedSavedAt: expectedSavedAt ?? (await savedAt(team, minutesId)),
      },
    })

  const reject = (
    team: Pick<Team, "id">,
    actor: string,
    minutesId: string,
    suggestionId: string
  ) =>
    rejectSuggestion({
      ctx: ctx(actor),
      input: { ...at(team, minutesId), suggestionId },
    })

  const rowsOf = async (team: Team, minutesId: string, table: string) =>
    tableOf((await readOne(team, team.kwaku, minutesId)).values, table)

  const rowOf = async (
    team: Team,
    minutesId: string,
    table: string,
    id: string
  ) =>
    (await rowsOf(team, minutesId, table)).find(
      (row) => textIn(row, "id") === id
    )

  const requestsOf = ({ id }: Pick<Team, "id">) =>
    database
      .select()
      .from(aiRequests)
      .where(eq(aiRequests.projectId, id))
      .orderBy(asc(aiRequests.askedAt), asc(aiRequests.id))

  const storedOf = async (minutesId: string, id: string) => {
    const [found] = await database
      .select()
      .from(aiSuggestions)
      .where(
        and(eq(aiSuggestions.minutesId, minutesId), eq(aiSuggestions.id, id))
      )

    return found
  }

  return {
    ...world,
    ai,
    onPlan,
    draft,
    askAi: ask,
    propose,
    acceptOne: accept,
    rejectOne: reject,
    savedAtOfDraft: savedAt,
    rowsOf,
    rowOf,
    requestsOf,
    storedOf,
  }
}
