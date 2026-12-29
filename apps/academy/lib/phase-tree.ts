import { myContext, type EnteredProject } from "@/lib/projects"
import { phaseTreeOf, type PhaseTree } from "@/server/phases/phase-tree"

export { phaseTreeOf, type PhaseTree }

// The same, for the signed-in person.
export const loadPhaseTree = async (entered: EnteredProject) =>
  phaseTreeOf(await myContext(), entered)
