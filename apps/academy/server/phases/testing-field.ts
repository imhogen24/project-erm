import { files, personProjectRoles, phaseSignatures } from "@/db/schema"
import type { Workbook } from "@/db/workbook-list"
import {
  DATA_REPORT,
  FIELD_LOG,
  INSTRUMENT_LOG,
  INVESTIGATION_PLAN,
  PROBLEM_FILTER,
  RESEARCH_AIMS,
  RESEARCH_BRIEF,
  SOURCE_LOG,
  STAKEHOLDER_CONTEXT,
} from "@/lib/tool-id"
import {
  sampleParameters,
  sampleReadings,
} from "@/scripts/db/seed-field-readings"
import { sampleClarifications, sampleInquiry } from "@/scripts/db/seed-inquiry"
import {
  sampleInstruments,
  samplePlan,
  sampleSources,
} from "@/scripts/db/seed-investigation"
import { sampleContext, sampleProblems } from "@/scripts/db/seed-problem"
import { NOW } from "@/server/projects/testing"

import { createReviewWorld, type Team } from "./testing"

const signers = {
  "04A": ["PL", "DE", "AN"],
  "04B": ["DE", "AN", "TE"],
  "04C": ["PL", "DE", "AN"],
  "04D": ["PL", "DE", "AN"],
  "04E": ["PL", "DE", "AN"],
} as const

// A moment after the tests' own now.
export const at = (minutes: number) =>
  new Date(NOW.getTime() + minutes * 60_000)

// The field investigation of a research team, with its sample on every screen.
export function createFieldWorld() {
  const world = createReviewWorld()

  const { database } = world

  const holdersIn = (made: Team) => ({
    PL: made.kwaku,
    DE: made.esi,
    AN: made.abena,
    TE: made.kwaku,
  })

  // Submits with the release list on Yes and every signature on the work as it is, so
  // a refusal is about the work. Nobody can sign unfinished work, so the signatures are
  // put there, as those are that were given before a limit was raised.
  async function submitSigned(
    made: Team,
    workbook: keyof typeof signers,
    minutes: number
  ) {
    await world.tickAll(made, made.kwaku, workbook)

    const { version } = await world.view(made, made.kwaku, workbook)
    const holds = holdersIn(made)

    await database.insert(phaseSignatures).values(
      signers[workbook].map((role) => ({
        projectId: made.id,
        workbook,
        role,
        personId: holds[role],
        signedAt: at(minutes),
        version,
      }))
    )
    await world.submit(made, made.kwaku, at(minutes), workbook)
  }

  async function submitPhase(
    made: Team,
    workbook: keyof typeof signers,
    minutes: number
  ) {
    await world.tickAll(made, made.kwaku, workbook satisfies Workbook)

    const holds = holdersIn(made)

    for (const role of signers[workbook]) {
      await world.sign(made, holds[role], role, { workbook })
    }

    await world.submit(made, made.kwaku, at(minutes), workbook)
  }

  async function approvePhase(
    made: Team,
    workbook: keyof typeof signers,
    minutes: number
  ) {
    await submitPhase(made, workbook, minutes)
    await world.approve(made, made.lecturer, { workbook, now: at(minutes + 1) })
  }

  // A research project whose first phase is approved, with the five screens filled in.
  const started = world.once(async (): Promise<Team> => {
    const who = await world.setUp()

    await world.setWorkspace(who.workspace, { plan: "capstone_pro" })

    const id = await world.start(who.kwaku, who.workspace, {
      title: "Field study",
      output: "research",
      researchFirst: "",
    })

    await world.join(id, who.kwaku, who.esi, ["DE"])
    await world.join(id, who.kwaku, who.abena, ["AN"])
    await database
      .insert(personProjectRoles)
      .values({ projectId: id, personId: who.kwaku, role: "TE" })
    await world.makeReady(id, who.kwaku, who.lecturer)

    const made = { ...who, id }

    const [file] = await database
      .insert(files)
      .values({
        storage: "seed",
        key: "research-context--test.png",
        name: "research-context.png",
        size: 1000,
        contentType: "image/png",
        uploadedBy: who.kwaku,
        projectId: id,
      })
      .returning({ id: files.id })

    const picture = `file:${file!.id}`

    for (const [toolId, values] of [
      [PROBLEM_FILTER, sampleProblems],
      [
        STAKEHOLDER_CONTEXT,
        {
          ...sampleContext,
          contextDiagram: { scene: picture, image: picture },
        },
      ],
      [RESEARCH_AIMS, sampleInquiry],
      [RESEARCH_BRIEF, sampleClarifications],
    ] as const) {
      await world.save(made, made.kwaku, toolId, values)
    }

    await approvePhase(made, "04A", 0)

    for (const [toolId, values] of [
      [INVESTIGATION_PLAN, samplePlan],
      [SOURCE_LOG, sampleSources],
      [INSTRUMENT_LOG, sampleInstruments],
      [
        FIELD_LOG,
        { ...sampleReadings, setupPhotos: { scene: picture, image: picture } },
      ],
      [DATA_REPORT, sampleParameters],
    ] as const) {
      await world.save(made, made.kwaku, toolId, values)
    }

    return made
  })

  return { ...world, started, submitPhase, submitSigned, approvePhase }
}
