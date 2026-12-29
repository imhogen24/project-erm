import type { Transaction } from "@imhogen/engine/audit"
import { EngineError } from "@imhogen/engine/errors"
import type { Reader } from "@imhogen/engine/permissions"
import { and, eq, ne } from "drizzle-orm"

import { closingPurchases, type ClosingPurchase } from "@/db/closing-lists"
import { toolRecords } from "@/db/schema"
import {
  closingChoice,
  type ClosingChoice,
  type ClosingQuestions,
} from "@/lib/closing-choice"
import { closingFeeMessages } from "@/lib/closing-payment"
import { RESEARCH_VAULT } from "@/lib/tool-id"
import { whyNotLinked } from "@/server/phases/read-road"
import { studentsOn } from "@/server/projects/project-people"
import type { Project } from "@/server/projects/with-project"
import { invalidInput } from "@/server/workspaces/workspace-errors"
import { namesDesign } from "@/lib/design-handoffs"

type OnRoute = Pick<Project, "id" | "serviceTrack">

// The saved answers of P8.3, also of a draft.
async function vaultOf(database: Reader, projectId: string) {
  const [record] = await database
    .select({ payload: toolRecords.payload })
    .from(toolRecords)
    .where(
      and(
        eq(toolRecords.projectId, projectId),
        eq(toolRecords.toolId, RESEARCH_VAULT),
        ne(toolRecords.state, "void")
      )
    )

  return record?.payload
}

// Whether this is a research project that a linked design project can start from: it did
// not end badly, and names a handoff that becomes a design. Without one a team would pay
// for a design that can never start.
const mayStartDesign = async (database: Reader, project: OnRoute) =>
  project.serviceTrack === "AC-RD" &&
  namesDesign(await vaultOf(database, project.id)) &&
  (await whyNotLinked(database, project)) === undefined

// What the leader is asked when the payment starts or changes. A research project that
// ended badly after both were chosen can still go back to itself alone.
export async function closingQuestionsOf(
  database: Reader,
  project: OnRoute,
  chosen: ClosingPurchase = "project"
): Promise<ClosingQuestions> {
  const mayStart = await mayStartDesign(database, project)
  const students = (await studentsOn(database, project.id)).length

  return {
    ...((mayStart || chosen !== "project") && {
      bought: mayStart ? closingPurchases : ["project"],
    }),
    ...(students > 1 && { students }),
  }
}

// The leader's choice, checked again with the project locked. It holds no amount, and
// anything else that was sent is dropped. Someone left alone on the team splits nothing.
export async function checkedChoice(
  transaction: Transaction,
  project: OnRoute,
  input: ClosingChoice
): Promise<{ bought: ClosingPurchase; isSplit: boolean }> {
  const parsed = closingChoice.safeParse(input)

  if (!parsed.success) {
    throw invalidInput(parsed.error)
  }

  const { bought, how } = parsed.data

  if (
    bought === "research_with_design" &&
    !(await mayStartDesign(transaction, project))
  ) {
    throw new EngineError("INVALID_STATE", closingFeeMessages.noLinkedDesign)
  }

  return {
    bought,
    isSplit:
      how === "split" && (await studentsOn(transaction, project.id)).length > 1,
  }
}
