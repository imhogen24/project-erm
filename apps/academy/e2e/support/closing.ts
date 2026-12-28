import { eq } from "drizzle-orm"

import { personProjectRoles, projects } from "@/db/schema"
import { PARITY_INDEX } from "@/lib/tool-id"
import { handInPhases } from "@/scripts/db/hand-in-phases"
import {
  completeProductPhases,
  sampleParityValues,
} from "@/scripts/db/peeler-answers"
import { saveScreen } from "@/server/phases/save-screen"

import { asPerson, makeReadyProject, withDatabase } from "./data"
import { expect } from "./test"

// Builds a fresh product design project with P1 to P6 approved through the app's own
// steps and P7.1 filled like Cassava Peeler Ready to Close (22/23 specs, 4/5 audits).
export async function makeClosingProject() {
  const made = await makeReadyProject()
  const { project, leader, supervisor } = made
  const projectId = project.id

  await withDatabase(async (database) => {
    await database
      .insert(personProjectRoles)
      .values(
        (["DE", "AN", "CA", "TE"] as const).map((role) => ({
          projectId,
          personId: leader.id,
          role,
        }))
      )
      .onConflictDoNothing()

    const now: readonly [number, number] = [0, 0]

    const [stored] = await database
      .select({ requestId: projects.requestId, name: projects.name })
      .from(projects)
      .where(eq(projects.id, projectId))

    const reached = await handInPhases(
      database,
      (email) =>
        Promise.resolve(email === leader.email ? leader.id : supervisor.id),
      {
        ...stored!,
        serviceTrack: "AC-PD",
        leader,
        supervisor,
        phases: completeProductPhases(leader, {
          "02A": now,
          "02B": now,
          "02C": now,
          "02D": now,
          "02E": now,
          "02F": now,
        }),
      }
    )

    expect(reached?.projectId).toBe(projectId)

    await saveScreen({
      ctx: asPerson(database, leader),
      input: {
        projectId,
        toolId: PARITY_INDEX,
        values: sampleParityValues({ all: false }),
      },
    })
  })

  return made
}
