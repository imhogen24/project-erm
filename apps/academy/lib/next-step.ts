import type { InboxKind } from "@/lib/inbox"
import type { ShownPhaseState } from "@/lib/phase-state"
import {
  calendarPath,
  formPath,
  phasePath,
  teamPath,
} from "@/lib/project-paths"
import {
  phaseOfRoute,
  phaseTitle,
  type ServiceTrack,
} from "@/lib/project-routes"
import type { OpenedState } from "@/lib/road-progress"
import type { ProjectSetup, SetupPart } from "@/server/projects/project-setup"

// What a project waits on now: a part of its set-up or the phase that opened last, who must
// act, and the page where it is done.
export type ProjectStep = {
  title: string
  href: string
  // "Waits for the team to propose it".
  says: string
  isTeams: boolean
  // Where the phase stands. A part of the set-up has none.
  state?: ShownPhaseState
}

export type NamedPart = { name: string; href: string; part: SetupPart }

export const setupParts = (
  projectId: string,
  { form, team, supervisor, calendar }: ProjectSetup
): NamedPart[] => [
  { name: "Project form", href: formPath(projectId), part: form },
  { name: "Team", href: teamPath(projectId), part: team },
  { name: "Supervisor", href: teamPath(projectId), part: supervisor },
  { name: "Calendar", href: calendarPath(projectId), part: calendar },
]

type Wait = { says: string; isTeams: boolean }

const team = (does: string): Wait => ({
  says: `Waits for the team to ${does}`,
  isTeams: true,
})

const other = (who: string, does: string): Wait => ({
  says: `Waits for ${who} to ${does}`,
  isTeams: false,
})

// Who must act on a part of the set-up, by what is missing (project-setup.ts).
export function waitOfPart(missing: string, supervisor: string): Wait {
  switch (missing) {
    case "Not complete":
      return team("complete it")
    case "No student yet":
      return other("a student", "join")
    case "No supervisor yet":
      return team("name a supervisor")
    case "Not confirmed":
      return team("name another supervisor")
    case "Waiting to be confirmed":
      return other("the supervisor", "be confirmed")
    case "Has not accepted yet":
      return other("the supervisor", "accept")
    case "Not proposed yet":
      return team("propose it")
    case "Sent back":
      return team("propose it again")
    case "Waiting for the supervisor":
      return other(supervisor, "agree")
    default:
      return { says: missing, isTeams: false }
  }
}

const waitOfPhase = (
  state: ShownPhaseState,
  supervisor: string
): Wait | undefined => {
  switch (state) {
    case "open":
      return team("submit it for review")
    case "open_for_change":
      return team("submit the change for review")
    case "sent_back":
      return team("submit it again")
    case "in_review":
      return other(supervisor, "approve it or send it back")
    default:
      return undefined
  }
}

// Nothing for a project that is finished or closed: the page does not ask for one.
export function projectStep({
  projectId,
  isSettingUp,
  track,
  parts,
  opened,
  supervisor = "the supervisor",
}: {
  projectId: string
  isSettingUp: boolean
  track: ServiceTrack
  parts: readonly NamedPart[]
  // The oldest first, as phaseStatesOf returns them.
  opened: readonly OpenedState[]
  supervisor?: string
}): ProjectStep | undefined {
  const first = parts.find(({ part }) => !part.isDone)

  if (isSettingUp && first) {
    return {
      title: first.name,
      href: first.href,
      ...waitOfPart(first.part.missing ?? "", supervisor),
    }
  }

  const newest = opened.findLast(({ state }) => state !== "skipped")
  const phase = newest && phaseOfRoute(track, newest.workbook)
  const wait = newest && waitOfPhase(newest.state, supervisor)

  return (
    phase &&
    wait && {
      title: phaseTitle(phase),
      href: phasePath(projectId, phase.workbook),
      state: newest.state,
      ...wait,
    }
  )
}

// What the button of a row says, by what opens.
export const openNames = {
  sent_back: "Open phase",
  open_for_change: "Open phase",
  mark: "Open phase",
  phase: "Review phase",
  change_request: "Open phase",
  checked_mark: "Open phase",
  thesis: "Open thesis",
  test_plan: "Open test plan",
  minutes: "Open minutes",
  mention: "Open comment",
  task: "Open minutes",
} as const satisfies Record<InboxKind, string>
