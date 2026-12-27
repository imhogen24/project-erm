import { personProjectRoles } from "@/db/schema"
import { CONSTR_REQS, MATH_GROUPS } from "@/lib/tool-id"
import { sampleConstrReqs, sampleMathGroups } from "@/scripts/db/seed-layout"

import { makeConceptPhase, saveAs, takeThrough, withDatabase } from "./data"

// A project whose third phase is open, with its first two screens filled in from the
// sheet.
export async function makeLayoutPhase() {
  const made = await makeConceptPhase()
  const { project, leader } = made

  await takeThrough(made, "02B")
  await withDatabase((database) =>
    database
      .insert(personProjectRoles)
      .values({ personId: leader.id, projectId: project.id, role: "CA" })
      .onConflictDoNothing()
  )
  await saveAs(leader, project.id, CONSTR_REQS, sampleConstrReqs)
  await saveAs(leader, project.id, MATH_GROUPS, sampleMathGroups)

  return made
}
