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
  machinesBesideProcess: {
    one: "linked machine project beside each process project",
    many: "linked machine projects beside each process project",
  },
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

// Who sets a limit, as the messages name it. The plan's name would be wrong on a
// value the workspace has of its own.
const holderOf = (workspace: OnPlan, limits: readonly Limit[]) =>
  limits.every((limit) => workspace.ownLimits[limit] === undefined)
    ? planInForce(workspace).name
    : "This workspace"

const allowedText = (limit: CountLimit, allowed: number) =>
  `${allowed} ${allowed === 1 ? counted[limit].one : counted[limit].many}`

// The refusal of one more machine of a process project that is open. It names both
// limits, since the machine would have passed on either.
export function noRoomForMachine(workspace: OnPlan): EngineError {
  const limits = limitsOf(workspace)

  const texts = (["activeProjects", "machinesBesideProcess"] as const).flatMap(
    (limit) => {
      const allowed = limits[limit]

      return allowed === null ? [] : allowedText(limit, allowed)
    }
  )

  return new EngineError(
    "LIMIT_EXCEEDED",
    `${holderOf(workspace, ["activeProjects", "machinesBesideProcess"])} allows ${texts.join(", and ")}.`
  )
}

type LimitCheck =
  | { workspace: OnPlan; limit: CountLimit; inUse: number }
  | { workspace: OnPlan; limit: Feature; inUse?: undefined }

// Why there is no room for one more, or why the plan does not include it, in the
// words people see. Undefined when it is allowed.
export function limitProblem({
  workspace,
  limit,
  inUse,
}: LimitCheck): string | undefined {
  const limits = limitsOf(workspace)
  const holder = holderOf(workspace, [limit])

  if (inUse === undefined) {
    return limits[limit]
      ? undefined
      : `${holder} does not include ${featureNames[limit]}.`
  }

  const allowed = limits[limit]

  return allowed === null || inUse < allowed
    ? undefined
    : `${holder} allows ${allowedText(limit, allowed)}.`
}

// Allows one more, or throws LIMIT_EXCEEDED with the message people see. For a
// count, lock the workspace's row and count in the transaction that adds the
// new one; otherwise two people adding at once both pass.
export function checkLimit(check: LimitCheck): void {
  const problem = limitProblem(check)

  if (problem) {
    throw new EngineError("LIMIT_EXCEEDED", problem)
  }
}
