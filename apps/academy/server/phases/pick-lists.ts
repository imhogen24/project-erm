import type { Database } from "@/db"
import type { ToolDefinition } from "@imhogen/engine/tools/define-tool"

import { withApprovedWork } from "@/server/thesis/offered-work"

import type { PhaseAnswers } from "./changed-fields"
import { withOtherScreens } from "./other-screens"

// The screen as its page shows it, with everything its pick lists offer: the rows of
// other screens, as `withOtherScreens` reads them, and for a chapter of the thesis the
// approved work of the phases it is about, as it is now.
export const screenWithLists = async (
  database: Pick<Database, "select">,
  projectId: string,
  tool: ToolDefinition,
  kept?: PhaseAnswers
): Promise<ToolDefinition> =>
  withApprovedWork(
    database,
    projectId,
    await withOtherScreens(database, projectId, tool, kept)
  )
