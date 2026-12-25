import { EngineError } from "@imhogen/engine/errors"

import { plans, type Limit, type Limits, type Plan } from "@/db/plans"
import type { Workspace } from "@/db/schema"

type OnPlan = Pick<Workspace, "plan" | "planEndsOn" | "ownLimits">

type CountLimit = {
  [Key in Limit]: Limits[Key] extends boolean ? never : Key
}[Limit]

// What a plan includes or not. The closing fee is not one: it is read with
// limitsOf, as nothing is refused because of it here.
export type Feature = Exclude<Limit, CountLimit | "paysClosingFee">

const counted: Record<CountLimit, { one: string; many: string }> = {
  activeProjects: { one: "active project", many: "active projects" },
  studentsInTeam: { one: "student in a team", many: "students in a team" },
}

const featureNames: Record<Feature, string> = {
  severalSupervisors: "more than one supervisor",
  dataImport: "data import",
  pdfWithoutWatermark: "PDFs without a watermark",
  completenessCheck: "the completeness check before a phase is submitted",
  meetingCalendar: "the meeting calendar",
  emailBuilder: "the email builder",
  aiHelpers: "AI helpers",
  aiMinutesSuggestions: "AI suggestions from minutes",
  ownStandardsLibrary: "its own standards library",
  teamOverview: "the team overview",
  clientPortal: "the client portal",
}

// The stored plan until its end date has passed, then Academy Free. The end
// date itself still counts. Today is read in UTC, which is Ghana's time.
export function planInForce(
  workspace: Pick<Workspace, "plan" | "planEndsOn">
): Plan {
  const today = new Date().toISOString().slice(0, 10)
  const hasEnded = workspace.planEndsOn !== null && workspace.planEndsOn < today

  return hasEnded ? plans.academy_free : plans[workspace.plan]
}

// Every limit of a workspace: its own value where it has one, which stays when
// the plan ends, otherwise the value of the plan in force.
export function limitsOf(workspace: OnPlan): Limits {
  return { ...planInForce(workspace).limits, ...workspace.ownLimits }
}

type LimitCheck =
  | { workspace: OnPlan; limit: CountLimit; inUse: number }
  | { workspace: OnPlan; limit: Feature; inUse?: undefined }

// Allows one more, or throws LIMIT_EXCEEDED with the message people see. For a
// count, lock the workspace's row and count in the transaction that adds the
// new one; otherwise two people adding at once both pass.
export function checkLimit({ workspace, limit, inUse }: LimitCheck): void {
  const limits = limitsOf(workspace)

  // The plan's name would be wrong on a value the workspace has of its own.
  const holder =
    workspace.ownLimits[limit] === undefined
      ? planInForce(workspace).name
      : "This workspace"

  if (inUse === undefined) {
    if (!limits[limit]) {
      throw new EngineError(
        "LIMIT_EXCEEDED",
        `${holder} does not include ${featureNames[limit]}.`
      )
    }

    return
  }

  const allowed = limits[limit]

  if (allowed !== null && !(inUse < allowed)) {
    const { one, many } = counted[limit]

    throw new EngineError(
      "LIMIT_EXCEEDED",
      `${holder} allows ${allowed} ${allowed === 1 ? one : many}.`
    )
  }
}
