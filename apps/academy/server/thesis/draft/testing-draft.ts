import type { JsonObject } from "@imhogen/engine/db/schema"
import { withIdsGivenBy } from "@imhogen/engine/records/kept-ids"
import { getTool } from "@imhogen/engine/tools/registry"
import { and, asc, eq } from "drizzle-orm"

import {
  aiRequests,
  aiSuggestions,
  auditLog,
  personProjectRoles,
  projectPhases,
  toolRecords,
  type Role,
} from "@/db/schema"
import type { PhaseState } from "@/db/project-lists"
import type { Workbook } from "@/db/workbook-list"
import { routes } from "@/lib/project-routes"
import {
  CONCEPT_SYNTHESIS,
  DESIGN_BRIEF,
  INSTRUMENT_LOG,
  MASTER_SPEC,
  RESEARCH_AIMS,
  RESEARCH_BRIEF,
  SOURCE_LOG,
  SOURCE_SCREENING,
} from "@/lib/tool-id"
import { sampleBrief } from "@/samples/brief"
import { sampleSynthesis } from "@/samples/concept-choice"
import { samplePrototypePhase, sampleTestedSpec } from "@/samples/prototype"
import { experimentAnswers } from "@/scripts/db/seed-experiments"
import { sampleClarifications, sampleInquiry } from "@/scripts/db/seed-inquiry"
import {
  sampleInstruments,
  sampleSources,
} from "@/scripts/db/seed-investigation"
import { sampleScreening } from "@/scripts/db/seed-literature"
import { mappingRecords } from "@/scripts/db/seed-process-phases"
import { proofAnswers } from "@/scripts/db/seed-proof"
import { standardWorkRecords } from "@/scripts/db/seed-standard-work"
import { createFakeAi } from "@/server/ai/fake"
import { createReviewWorld, type Team } from "@/server/phases/testing"
import { NOW } from "@/server/projects/testing"

import type { AiChapter } from "./chapter-schema"
import { draftChapter } from "./draft-chapter"

const seeder = { name: "Kwaku Boateng", email: "kwaku@x.example" }

// Sample answers of screens before the last phase of each route. Not of every screen:
// those with people, tests, drawings and tables of every kind.
const answers = {
  "AC-PD": [
    { toolId: DESIGN_BRIEF, values: sampleBrief },
    { toolId: MASTER_SPEC, values: sampleTestedSpec },
    { toolId: CONCEPT_SYNTHESIS, values: sampleSynthesis },
    ...samplePrototypePhase().map(([toolId, values]) => ({ toolId, values })),
  ],
  "AC-PR-A": [...mappingRecords(seeder), ...standardWorkRecords(seeder)],
  "AC-RD": [
    { toolId: RESEARCH_AIMS, values: sampleInquiry },
    { toolId: RESEARCH_BRIEF, values: sampleClarifications },
    { toolId: SOURCE_LOG, values: sampleSources },
    { toolId: INSTRUMENT_LOG, values: sampleInstruments },
    { toolId: SOURCE_SCREENING, values: sampleScreening },
    ...experimentAnswers("Supported"),
    ...proofAnswers,
  ],
} satisfies Partial<
  Record<string, readonly { toolId: string; values: JsonObject }[]>
>

export type Route = keyof typeof answers

const forms = {
  "AC-PD": { title: "Peeler of Adum" },
  "AC-PR-A": { title: "Line of Adum", output: "existing_process" },
  "AC-RD": { title: "Dryer of Adum", output: "research", researchFirst: "" },
} as const

// Student teams on Studio AI whose last phase is open, with approved sample answers put
// there and not typed through the app, and a fake AI.
export function createDraftWorld() {
  const world = createReviewWorld()
  const { database, ctx } = world
  const ai = createFakeAi()

  const putPhase = (
    { id }: Pick<Team, "id">,
    workbook: Workbook,
    state: PhaseState
  ) =>
    database
      .insert(projectPhases)
      .values({
        projectId: id,
        workbook,
        state,
        openedAt: NOW,
        approvedAt: NOW,
      })
      .onConflictDoUpdate({
        target: [projectPhases.projectId, projectPhases.workbook],
        set: { state, approvedAt: NOW },
      })

  const recordOf = async ({ id }: Pick<Team, "id">, toolId: string) => {
    const [record] = await database
      .select()
      .from(toolRecords)
      .where(and(eq(toolRecords.projectId, id), eq(toolRecords.toolId, toolId)))

    return record
  }

  // An approved answer of a screen, over the one there is. A screen that copies a table of
  // an earlier one has kept that copy since it was submitted.
  async function putAnswers(
    { id: projectId }: Pick<Team, "id">,
    toolId: string,
    values: JsonObject,
    state: "locked" | "draft" = "locked"
  ) {
    const tool = getTool(toolId)!
    const payload = withIdsGivenBy(tool, values, values)

    for (const field of tool.fields) {
      const from = "inherited" in field ? field.inherited : undefined

      if (from && "tool" in from) {
        const source = await recordOf({ id: projectId }, from.tool)

        payload[field.key] = source?.payload[from.field] ?? null
      }
    }

    await database
      .delete(toolRecords)
      .where(
        and(
          eq(toolRecords.projectId, projectId),
          eq(toolRecords.toolId, toolId)
        )
      )
    await database
      .insert(toolRecords)
      .values({ projectId, toolId, state, payload })
  }

  const starts = Object.fromEntries(
    Object.keys(answers).map((track) => [
      track,
      world.once(async () => {
        // SAFETY: the keys of this very object.
        const route = track as Route
        const who = await world.setUp()

        await world.setWorkspace(who.workspace, {
          plan: "studio_ai",
          name: "Room of Adum",
        })

        const id = await world.start(who.kwaku, who.workspace, forms[route])
        const team = { ...who, id }

        await world.join(id, who.kwaku, who.esi, ["DE"])
        await world.join(id, who.kwaku, who.abena, ["AN"])
        await world.makeReady(id, who.kwaku, who.lecturer)

        const { phases } = routes[route]

        for (const { workbook } of phases) {
          await putPhase(
            team,
            workbook,
            workbook === phases.at(-1)!.workbook ? "open" : "approved"
          )
        }

        for (const { toolId, values } of answers[route]) {
          await putAnswers(team, toolId, values)
        }

        return team
      }),
    ])
  )

  async function begin(route: Route = "AC-PD"): Promise<Team> {
    const team = await starts[route]!()

    ai.sent.length = 0
    ai.answers({ sections: [] })
    ai.meanwhile(() => Promise.resolve())

    return team
  }

  const ask = (
    { id }: Pick<Team, "id">,
    actor: string,
    toolId: string,
    now?: Date
  ) =>
    draftChapter({
      ctx: ctx(actor),
      input: { projectId: id, toolId },
      provider: ai.provider,
      now,
    })

  const requestsOf = ({ id }: Pick<Team, "id">) =>
    database
      .select()
      .from(aiRequests)
      .where(eq(aiRequests.projectId, id))
      .orderBy(asc(aiRequests.askedAt), asc(aiRequests.id))

  // The sections stored for a chapter, in their order.
  async function storedOn(team: Pick<Team, "id">, toolId: string) {
    const record = await recordOf(team, toolId)

    return record
      ? database
          .select()
          .from(aiSuggestions)
          .where(eq(aiSuggestions.recordId, record.id))
          .orderBy(asc(aiSuggestions.place))
      : []
  }

  const linesOn = (recordId: string) =>
    database
      .select()
      .from(auditLog)
      .where(
        and(eq(auditLog.recordId, recordId), eq(auditLog.field, "suggestions"))
      )

  async function addPersonAs({ id }: Pick<Team, "id">, role: Role) {
    const personId = await world.addPerson(
      `Ama ${role}`,
      `${role}@x.example`.toLowerCase()
    )

    await database
      .insert(personProjectRoles)
      .values({ personId, projectId: id, role })

    return personId
  }

  return {
    ...world,
    ai,
    begin,
    putPhase,
    putAnswers,
    askDraft: ask,
    requestsOf,
    recordOf,
    storedOn,
    linesOn,
    addPersonAs,
  }
}

// What was sent, as the AI reads it.
export type SentMaterial = {
  sections: { heading: string; hasText: boolean }[]
  limitations?: SentRow[]
  partsNotGiven?: string[]
  parts: {
    code: string
    title: string
    mayPick: boolean
    hasPictureYouCannotSee?: true
    rowsGiven: number
    rowsInAll: number
    rows: SentRow[]
  }[]
}

type SentRow = { key: string; name: string; says: [string, string][] }

export const materialIn = (text: string): SentMaterial => JSON.parse(text)

// The key the AI has for a row.
export function keyIn(text: string, name: string): string {
  const { parts, limitations = [] } = materialIn(text)

  const row = [...parts.flatMap(({ rows }) => rows), ...limitations].find(
    (each) => each.name === name
  )

  if (!row) {
    throw new Error(`${name} was not sent`)
  }

  return row.key
}

export const oneSection = (
  heading: string,
  text: string,
  sources: string[],
  parts: string[] = []
): AiChapter["sections"][number] => ({
  heading,
  paragraphs: [{ text, sources }],
  parts,
})
