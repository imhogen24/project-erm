import { and, eq } from "drizzle-orm"

import { personProjectRoles, phaseReleases, projectPhases } from "@/db/schema"
import {
  CONSTR_REQS,
  DEFINITIVE_SPEC,
  FEA_RESULTS,
  MATH_GROUPS,
  MESH_PARITY,
  VV_CHARTER,
} from "@/lib/tool-id"
import { atKnust } from "@/scripts/db/seed-data"
import { sampleConstrReqs, sampleMathGroups } from "@/scripts/db/seed-layout"
import { sampleDefinitiveSpec } from "@/scripts/db/seed-layout-rest"
import { sampleMeshParity } from "@/scripts/db/seed-mesh-parity"
import { fillScreens } from "@/scripts/db/seed-screens"
import { sampleCharter, sampleResults } from "@/scripts/db/seed-simulation"

import { makeReadyProject, putPhaseIn, saveAs, withDatabase } from "./data"

// A project in its fourth phase, as if those before it were approved, with the loads and
// the parts of the third. `isFilled` puts the sheet's sample on both screens.
export async function makeSimulationPhase({ isFilled = true } = {}) {
  const made = await makeReadyProject()
  const { project, leader } = made
  const now = new Date()

  await putPhaseIn(project.id, "approved")

  // Give the leader DE and AN too so one student can sign every P4 role.
  await withDatabase((database) =>
    database
      .insert(personProjectRoles)
      .values([
        { projectId: project.id, personId: leader.id, role: "DE" },
        { projectId: project.id, personId: leader.id, role: "AN" },
      ])
      .onConflictDoNothing()
  )

  // Open while its screens are filled in.
  await withDatabase((database) =>
    database.insert(projectPhases).values([
      {
        projectId: project.id,
        workbook: "02B",
        state: "approved",
        openedAt: now,
        approvedAt: now,
      },
      { projectId: project.id, workbook: "02C", openedAt: now },
    ])
  )
  await saveAs(leader, project.id, CONSTR_REQS, sampleConstrReqs)
  await saveAs(leader, project.id, MATH_GROUPS, sampleMathGroups)
  await saveAs(leader, project.id, DEFINITIVE_SPEC, sampleDefinitiveSpec)

  await withDatabase(async (database) => {
    await database
      .update(projectPhases)
      .set({ state: "approved", approvedAt: now })
      .where(
        and(
          eq(projectPhases.projectId, project.id),
          eq(projectPhases.workbook, "02C")
        )
      )
    await database
      .insert(projectPhases)
      .values({ projectId: project.id, workbook: "02D", openedAt: now })

    if (!isFilled) {
      return
    }

    const by = {
      name: leader.name,
      email: leader.email,
      details: atKnust("student", "+233 20 000 0000"),
    }

    await fillScreens(
      database,
      {
        projectId: project.id,
        requestId: project.id,
        records: [
          { by, toolId: VV_CHARTER, values: sampleCharter },
          {
            by,
            toolId: MESH_PARITY,
            values: sampleMeshParity,
            drawings: [{ field: "meshCanvas", picture: "mesh-density" }],
          },
          {
            by,
            toolId: FEA_RESULTS,
            values: sampleResults,
            drawings: [{ field: "contourPlots", picture: "fea-contours" }],
          },
        ],
      },
      async () => leader.id
    )

    await database.insert(phaseReleases).values(
      (["REL-01", "REL-02", "REL-03", "REL-05"] as const).map((item) => ({
        projectId: project.id,
        workbook: "02D" as const,
        item,
        isChecked: true,
        changedBy: leader.id,
        changedAt: now,
      }))
    )
  })

  return made
}
