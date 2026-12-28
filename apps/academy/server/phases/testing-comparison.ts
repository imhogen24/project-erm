import { files } from "@/db/schema"
import {
  CRITERIA_AND_WEIGHTS,
  EVIDENCE_AND_PRIOR_ART,
  NORMALIZED_MCDA,
  SEARCH_STRATEGY,
  SENSITIVITY_AND_GAPS,
  SOURCE_SCREENING,
  SYNTHESIS_AND_GAPS,
  TECH_REGISTRY,
} from "@/lib/tool-id"
import { sampleCriteria, sampleRegistry } from "@/scripts/db/seed-benchmark"
import { sampleEvidence, sampleSynthesis } from "@/scripts/db/seed-evidence"
import { sampleScreening, sampleSearch } from "@/scripts/db/seed-literature"
import { sampleMcda, sampleSensitivity } from "@/scripts/db/seed-mcda"

import type { Team } from "./testing"
import { createFieldWorld } from "./testing-field"

// The comparison of technologies of a research team: its literature review is approved,
// and the four screens of 04D hold the sample.
export function createComparisonWorld() {
  const world = createFieldWorld()
  const { database } = world

  async function pictureOf(made: Team, name: string) {
    const [file] = await database
      .insert(files)
      .values({
        storage: "seed",
        key: `${name}--benchmark.png`,
        name: `${name}.png`,
        size: 1000,
        contentType: "image/png",
        uploadedBy: made.kwaku,
        projectId: made.id,
      })
      .returning({ id: files.id })

    const picture = `file:${file!.id}`

    return { scene: picture, image: picture }
  }

  const compared = world.once(async (): Promise<Team> => {
    const made = await world.started()

    await world.approvePhase(made, "04B", 5)

    for (const [toolId, values] of [
      [SEARCH_STRATEGY, sampleSearch],
      [SOURCE_SCREENING, sampleScreening],
      [
        EVIDENCE_AND_PRIOR_ART,
        {
          ...sampleEvidence,
          prismaDiagram: await pictureOf(made, "prisma-flow"),
        },
      ],
      [SYNTHESIS_AND_GAPS, sampleSynthesis],
    ] as const) {
      await world.save(made, made.kwaku, toolId, values)
    }

    await world.approvePhase(made, "04C", 7)

    for (const [toolId, values] of [
      [CRITERIA_AND_WEIGHTS, sampleCriteria],
      [TECH_REGISTRY, sampleRegistry],
      [NORMALIZED_MCDA, sampleMcda],
      [
        SENSITIVITY_AND_GAPS,
        {
          ...sampleSensitivity,
          radarMap: await pictureOf(made, "dryer-radar"),
        },
      ],
    ] as const) {
      await world.save(made, made.kwaku, toolId, values)
    }

    return made
  })

  return { ...world, compared }
}
