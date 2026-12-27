import { personProjectRoles } from "@/db/schema"
import {
  CAD_CLASH_DFMA,
  DEFINITIVE_SPEC,
  PRELIM_LAYOUT,
} from "@/lib/tool-id"
import { atKnust } from "@/scripts/db/seed-data"
import {
  sampleCadDfma,
  sampleDefinitiveSpec,
  samplePrelimLayout,
} from "@/scripts/db/seed-layout-rest"
import { fillScreens } from "@/scripts/db/seed-screens"
import { tickRelease } from "@/server/phases/sign-phase"

import { withDatabase } from "./data"
import { makeLayoutPhase } from "./layout"

// A project whose third phase has all five screens filled from the sheet (with
// drawings on Prelim Layout and Definitive Spec), REL-01/02/04 Yes, REL-03 No, and
// nobody signed.
export async function makeFullLayoutPhase() {
  const made = await makeLayoutPhase()
  const { project, leader } = made

  const writer = {
    name: leader.name,
    email: leader.email,
    details: atKnust("student", "+233 20 000 0000"),
  }

  await withDatabase(async (database) => {
    await database
      .insert(personProjectRoles)
      .values({ personId: leader.id, projectId: project.id, role: "AN" })
      .onConflictDoNothing()

    await fillScreens(
      database,
      {
        projectId: project.id,
        requestId: project.id,
        records: [
          {
            by: writer,
            toolId: PRELIM_LAYOUT,
            values: samplePrelimLayout,
            drawings: [{ field: "layoutSketch", picture: "prelim-layout" }],
          },
          {
            by: writer,
            toolId: DEFINITIVE_SPEC,
            values: sampleDefinitiveSpec,
            drawings: [
              { field: "definitiveLayout", picture: "definitive-fits" },
            ],
          },
          { by: writer, toolId: CAD_CLASH_DFMA, values: sampleCadDfma },
        ],
      },
      async () => leader.id
    )

    for (const item of ["REL-01", "REL-02", "REL-04"]) {
      await tickRelease({
        ctx: { database, actor: leader.id },
        input: { projectId: project.id, workbook: "02C", item, isChecked: true },
      })
    }
  })

  return made
}
